use parquet::file::reader::{FileReader, SerializedFileReader};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::error::Error;
use std::fs::{self, File};
use std::io::Read;
use std::path::{Component, Path, PathBuf};

const COMMON_FIELDS: &[&str] = &["site_id", "date_local", "model", "snapshot_id"];
const MARINE_FIELDS: &[&str] = &[
    "wave_height_max",
    "wave_period_max",
    "wave_direction_dominant",
];
const WEATHER_FIELDS: &[&str] = &[
    "precipitation_sum",
    "precipitation_hours",
    "wind_speed_10m_max",
    "wind_speed_10m_mean",
    "wind_direction_10m_dominant",
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "relative_humidity_2m_mean",
    "pressure_msl_mean",
];
const ALL_FIELDS: &[&str] = &[
    "site_id",
    "date_local",
    "model",
    "snapshot_id",
    "wave_height_max",
    "wave_period_max",
    "wave_direction_dominant",
    "precipitation_sum",
    "precipitation_hours",
    "wind_speed_10m_max",
    "wind_speed_10m_mean",
    "wind_direction_10m_dominant",
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "relative_humidity_2m_mean",
    "pressure_msl_mean",
];

#[derive(Debug, Deserialize)]
struct Manifest {
    dataset: String,
    revision: String,
    license: Option<String>,
    #[serde(alias = "parquet_files")]
    files: Vec<ManifestFile>,
}

#[derive(Debug, Deserialize)]
struct ManifestFile {
    path: String,
    size: u64,
    sha256: String,
    url: Option<String>,
}

#[derive(Debug, Serialize)]
struct ParquetReport {
    path: String,
    row_count: i64,
    columns: Vec<String>,
}

#[derive(Debug, Serialize)]
struct VerificationReport {
    status: &'static str,
    dataset: String,
    revision: String,
    license: Option<String>,
    manifest_files_verified: usize,
    parquet_files: Vec<ParquetReport>,
    total_parquet_rows: i64,
    source_columns: Vec<String>,
}

fn safe_relative_path(value: &str) -> Result<PathBuf, Box<dyn Error>> {
    let path = Path::new(value);
    if path.as_os_str().is_empty()
        || path
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
    {
        return Err(format!("manifest contains unsafe relative path: {value}").into());
    }
    Ok(path.to_path_buf())
}

fn sha256_file(path: &Path) -> Result<String, Box<dyn Error>> {
    let mut file = File::open(path)?;
    let mut digest = Sha256::new();
    let mut buffer = [0u8; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    Ok(hex::encode(digest.finalize()))
}

fn inspect_parquet(
    root: &Path,
    manifest_file: &ManifestFile,
) -> Result<ParquetReport, Box<dyn Error>> {
    let relative = safe_relative_path(&manifest_file.path)?;
    let file_path = root.join(&relative);
    let canonical_root = root.canonicalize()?;
    let canonical_file = file_path.canonicalize()?;
    if !canonical_file.starts_with(&canonical_root) {
        return Err(format!(
            "manifest path resolves outside snapshot: {}",
            manifest_file.path
        )
        .into());
    }
    let reader = SerializedFileReader::new(File::open(&canonical_file)?)?;
    let metadata = reader.metadata().file_metadata();
    let columns = metadata
        .schema_descr()
        .columns()
        .iter()
        .map(|column| column.path().string())
        .collect::<Vec<_>>();
    let expected_specific = if manifest_file.path.contains("/marine_") {
        MARINE_FIELDS
    } else if manifest_file.path.contains("/weather_") {
        WEATHER_FIELDS
    } else {
        return Err(format!(
            "unrecognized Parquet source partition: {}",
            manifest_file.path
        )
        .into());
    };
    let missing = COMMON_FIELDS
        .iter()
        .chain(expected_specific)
        .filter(|field| !columns.iter().any(|column| column == **field))
        .copied()
        .collect::<Vec<_>>();
    if !missing.is_empty() {
        return Err(format!(
            "{} is missing required partition columns: {}",
            manifest_file.path,
            missing.join(", ")
        )
        .into());
    }
    Ok(ParquetReport {
        path: manifest_file.path.clone(),
        row_count: metadata.num_rows(),
        columns,
    })
}

fn verify(snapshot_root: &Path) -> Result<VerificationReport, Box<dyn Error>> {
    let manifest_path = snapshot_root.join("snapshot-manifest.json");
    let manifest: Manifest = serde_json::from_slice(&fs::read(&manifest_path)?)?;
    if manifest.revision.len() != 40 || !manifest.revision.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("manifest revision must be a 40-character commit SHA".into());
    }
    if manifest.files.is_empty() {
        return Err("manifest has no files".into());
    }
    let mut listed = BTreeSet::new();
    let mut parquet_files = Vec::new();
    let mut schemas_by_partition: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    let mut source_columns = BTreeSet::new();
    for entry in &manifest.files {
        let relative = safe_relative_path(&entry.path)?;
        if !listed.insert(entry.path.clone()) {
            return Err(format!("duplicate manifest entry: {}", entry.path).into());
        }
        let path = snapshot_root.join(relative);
        let metadata = fs::metadata(&path)?;
        if metadata.len() != entry.size {
            return Err(format!(
                "size mismatch for {}: expected {}, got {}",
                entry.path,
                entry.size,
                metadata.len()
            )
            .into());
        }
        let actual = sha256_file(&path)?;
        if !actual.eq_ignore_ascii_case(&entry.sha256) {
            return Err(format!("SHA-256 mismatch for {}", entry.path).into());
        }
        if entry.path.ends_with(".parquet") {
            let report = inspect_parquet(snapshot_root, entry)?;
            let partition = entry
                .path
                .split('/')
                .nth(1)
                .ok_or("invalid Parquet partition path")?
                .to_string();
            let schema = report.columns.iter().cloned().collect::<BTreeSet<_>>();
            source_columns.extend(schema.iter().cloned());
            if let Some(previous) = schemas_by_partition.get(&partition) {
                if previous != &schema {
                    return Err(
                        format!("schema drift detected in {partition}: {}", entry.path).into(),
                    );
                }
            } else {
                schemas_by_partition.insert(partition, schema);
            }
            parquet_files.push(report);
        }
        let _ = &entry.url;
    }
    if parquet_files.is_empty() {
        return Err("manifest contains no Parquet source files".into());
    }
    let missing_union = ALL_FIELDS
        .iter()
        .filter(|field| !source_columns.contains(**field))
        .copied()
        .collect::<Vec<_>>();
    if !missing_union.is_empty() {
        return Err(format!(
            "source partitions are missing expected dataset fields: {}",
            missing_union.join(", ")
        )
        .into());
    }
    parquet_files.sort_by(|a, b| a.path.cmp(&b.path));
    let total_parquet_rows = parquet_files.iter().map(|file| file.row_count).sum();
    Ok(VerificationReport {
        status: "verified",
        dataset: manifest.dataset,
        revision: manifest.revision,
        license: manifest.license,
        manifest_files_verified: manifest.files.len(),
        parquet_files,
        total_parquet_rows,
        source_columns: source_columns.into_iter().collect(),
    })
}

fn main() {
    let mut args = env::args().skip(1);
    let command = args.next().unwrap_or_default();
    let result = match command.as_str() {
        "verify" => {
            let root = args.next().map(PathBuf::from).unwrap_or_else(|| {
                PathBuf::from("data/raw/huggingface/04baf4a936fbae9934d047b77e1c715ed8a195c3")
            });
            verify(&root).and_then(|report| {
                println!("{}", serde_json::to_string_pretty(&report)?);
                Ok(())
            })
        }
        _ => Err("usage: pipeline-cli verify [snapshot-directory]".into()),
    };
    if let Err(error) = result {
        eprintln!("pipeline-cli: {error}");
        std::process::exit(1);
    }
}
