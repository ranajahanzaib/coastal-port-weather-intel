# Temporal resolution

The active research view uses source daily aggregates and local calendar dates (`date_local`). It does not assert an hourly value or interpolate a continuous condition between days. Consecutive-day metrics are discrete daily runs.

The ERA5 and ECMWF WAM entries in the local daily release have separate products and record types. WAM runs are selected by snapshot and kept separate. Hourly ERA5 extraction and other native-resolution products have not been acquired, so the application does not offer hourly analysis.
