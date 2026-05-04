# 02 — Surface Water Detection & Seasonal Monitoring
### Aral Sea Remnant | Sentinel-2 NDWI/MNDWI Time Series (2019–2024)

![Platform](https://img.shields.io/badge/Platform-Google%20Earth%20Engine-4285F4?logo=google&logoColor=white)
![Sensor](https://img.shields.io/badge/Sensor-Sentinel--2%20MSI%20SR-00897B)
![Language](https://img.shields.io/badge/Scripts-JavaScript%20%7C%20Python-F9A825)
![Status](https://img.shields.io/badge/Status-Complete-2E7D32)
![License](https://img.shields.io/badge/License-MIT-1565C0)

---

## Key Findings

> The Aral Sea remnant lost measurable open water surface between 2019 and 2024.
> Analysis of summer (JJA) composites — the most reliable season for water detection in this arid environment — reveals statistically significant declining trends in both sub-basins.

| Sub-region | Summer 2019 | Summer 2024 | Net Change | Trend | R² | Significance |
|---|---|---|---|---|---|---|
| **North Aral Sea** | 3,510 km² | 3,217 km² | −293 km² | −75 km²/yr | 0.82 | p < 0.05 |
| **Western South Aral** | 6,137 km² | 4,130 km² | −2,007 km² | −354 km²/yr | 0.83 | p < 0.05 |

*Derived from Sentinel-2 SR MNDWI > 0.0 threshold applied to June–August median composites. See [data quality notes](#data-quality--limitations) on winter months.*

---

## Visual Results

### Summer Water Area Trend (2019–2024)
*Cleanest signal: snow-free, low cloud, peak water/land contrast*

![Summer JJA Trend](figures/summer_water_trend_jja.png)

---

### Monthly Time Series with Snow Contamination Flagged
*Yellow shading marks Dec–Feb months where MNDWI may overestimate water due to snow/ice. Trend is computed on snow-free months only.*

![Monthly Time Series](figures/ndwi_timeseries_monthly.png)

---

### Seasonal Variability by Year
*Hatched DJF bars are flagged as potentially unreliable. Spring/Summer/Autumn bars show consistent seasonal cycle.*

![Seasonal Variability](figures/seasonal_variability.png)

---

### Net Change 2019 → 2024
*Based on annual water masks classified from full-year composites.*

![Change Detection Summary](figures/change_detection_summary.png)

---

## Scientific Background

### Why NDWI / MNDWI?
Water bodies have high reflectance in visible wavelengths and very low reflectance in NIR and SWIR. Two indices exploit this:

| Index | Formula (Sentinel-2) | Reference | Preferred For |
|---|---|---|---|
| NDWI | (B3 − B8) / (B3 + B8) | McFeeters (1996) | Open water; general use |
| MNDWI | (B3 − B11) / (B3 + B11) | Xu (2006) | Arid environments; reduces built-up/sand confusion |

MNDWI is used as the primary index here. Threshold: **MNDWI > 0.0** = water pixel.

---

## Project Workflow

```
Sentinel-2 SR Archive (2019–2024)
         │
         ▼
[01] AOI Setup & Data Exploration
     Define bounding box, check scene counts, visualise composites
         │
         ▼
[02] NDWI Time Series → monthly_water_area.csv
     SCL cloud masking → NDWI/MNDWI per image → monthly composites
     → reduceRegion to extract water area (km²) per month per region
         │
         ▼
[03] Water Classification → seasonal GeoTIFFs
     MNDWI threshold + morphological clean-up → binary water masks
     → seasonal composites (DJF/MAM/JJA/SON) + annual → GeoTIFF export
         │
         ▼
[04] Change Detection → change_detection_2019_2024.tif
     Compare 2019 vs 2024 annual masks → 4-class change map
     → water occurrence frequency map (0–100% across 2019–2024)
         │
         ▼
[05] Post-Processing (Python) → figures/
     Read CSVs, compute snow-free trends, generate 5 publication figures
```

---

## Datasets

| Dataset | GEE Asset | Resolution | Use |
|---|---|---|---|
| Sentinel-2 SR Harmonized | `COPERNICUS/S2_SR_HARMONIZED` | 10–20 m | Primary analysis |
| JRC Global Surface Water v1.4 | `JRC/GSW1_4/GlobalSurfaceWater` | 30 m | Validation reference |
| SRTM DEM | `USGS/SRTMGL1_003` | 30 m | Topographic context |
| ESA WorldCover 2021 | `ESA/WorldCover/v200` | 10 m | Land cover context |

All accessed via Google Earth Engine — no manual download required for GEE scripts.

---

## Repository Structure

```
02_Surface_Water_NDWI_TimeSeries/
├── data_raw/
│   ├── data_sources.md              # Full dataset catalogue
│   └── aoi_aral_sea_basin.geojson   # AOI boundary (exported from Script 01)
├── data_processed/
│   ├── water_area_monthly_2019_2024.csv
│   ├── water_area_north_aral_monthly.csv
│   ├── water_area_south_aral_monthly.csv
│   ├── water_area_seasonal_2019_2024.csv
│   └── change_stats_2019_2024.csv
├── scripts/
│   ├── 01_GEE_explore_aoi.js           # AOI definition & imagery exploration
│   ├── 02_GEE_ndwi_timeseries.js       # Monthly NDWI time series & CSV export
│   ├── 03_GEE_water_classification.js  # Binary water masks & seasonal GeoTIFFs
│   ├── 04_GEE_change_detection.js      # Multi-year change map & frequency map
│   └── 05_postprocessing_viz.py        # Python visualisation & statistics
├── outputs/
│   ├── classified/          # Seasonal + annual water masks (GeoTIFF)
│   ├── change_map/          # Change detection & frequency GeoTIFFs
│   └── README.md            # Output file specifications
├── figures/
│   ├── summer_water_trend_jja.png      # ** PRIMARY RESULT **
│   ├── ndwi_timeseries_monthly.png
│   ├── seasonal_variability.png
│   ├── annual_water_area.png
│   └── change_detection_summary.png
├── .gitignore
├── requirements.txt
└── README.md
```

---

## How to Run

### GEE Scripts (Scripts 01–04)
1. Go to [code.earthengine.google.com](https://code.earthengine.google.com)
2. Paste each script from `scripts/` in order (01 → 04)
3. Click **Run**, then open the **Tasks** tab to export CSV and GeoTIFF files to Google Drive
4. Download files and place them in `data_processed/` and `outputs/`

### Python Post-Processing (Script 05)
```bash
git clone https://github.com/majidabd24/02_Surface_Water_NDWI_TimeSeries.git
cd 02_Surface_Water_NDWI_TimeSeries
pip install -r requirements.txt
python scripts/05_postprocessing_viz.py
```
Figures are saved to `figures/`. If GEE CSVs are not yet present, the script runs on synthetic demo data automatically.

---

## Data Quality & Limitations

| Issue | Severity | Notes |
|---|---|---|
| **Winter snow/ice misclassification** | High | MNDWI misclassifies snow-covered salt flats as water. DJF months show 3–5× inflated values. All trends are computed on snow-free months (MAM+JJA+SON) only. |
| Mixed pixels at water boundary | Medium | 1-pixel morphological erosion applied in Script 03 to reduce edge noise |
| MNDWI threshold sensitivity | Medium | Tested at −0.1 / 0.0 / +0.1. Primary threshold = 0.0. |
| S2 processing baseline offset (2022) | Low | Mitigated by using `S2_SR_HARMONIZED` collection |
| GEE computation limits | Low | `bestEffort: true` used in `reduceRegion`; large exports split into tiles if needed |
| North Aral freeze (Dec–Feb) | Medium | Ice causes water area underestimation in winter; covered by snow artefact note |

---

## References

- McFeeters, S.K. (1996). The use of the Normalized Difference Water Index (NDWI). *International Journal of Remote Sensing*, 17(7), 1425–1432.
- Xu, H. (2006). Modification of NDWI to enhance open water features. *International Journal of Remote Sensing*, 27(14), 3025–3033.
- Micklin, P. (2007). The Aral Sea Disaster. *Annual Review of Earth and Planetary Sciences*, 35, 47–72.
- Pekel, J.-F. et al. (2016). High-resolution mapping of global surface water. *Nature*, 540, 418–422.

---

## Author

**Majid** — GIS & Remote Sensing | Hydrology | Earth Observation

[GitHub](https://github.com/majidabd24) · majidmonim@gmail.com

---

*Part of the [Majid GIS & RS Portfolio](https://github.com/majidabd24) — Project 02*
