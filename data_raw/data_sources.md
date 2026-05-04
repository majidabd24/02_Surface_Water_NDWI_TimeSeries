# Data Sources — Aral Sea NDWI Time Series Project

All primary data are accessed via Google Earth Engine (GEE). No manual downloads are required for the GEE scripts. The Python post-processing script (Script 05) reads CSVs that are exported from GEE to Google Drive.

---

## Primary Datasets

### 1. Sentinel-2 MSI Level-2A (Surface Reflectance, Harmonized)
| Property | Value |
|----------|-------|
| GEE Asset | `COPERNICUS/S2_SR_HARMONIZED` |
| Spatial Resolution | 10 m (VIS/NIR), 20 m (SWIR) |
| Temporal Coverage | June 2015 – present |
| Temporal Resolution | ~5 days (combined S-2A and S-2B) |
| Bands Used | B3 (Green), B8 (NIR), B11 (SWIR1), SCL (Scene Classification) |
| Projection | UTM (varies by tile); exported as EPSG:32640 (UTM Zone 40N) |
| Provider | ESA / Copernicus |
| Access | [GEE Catalog](https://developers.google.com/earth-engine/datasets/catalog/COPERNICUS_S2_SR_HARMONIZED) |
| Notes | The `HARMONIZED` version corrects for processing baseline changes (PB 4.0 offset in 2022). Always prefer this over `S2_SR`. |

**Bands of interest:**

| Band | Name | Wavelength | Resolution | Role |
|------|------|-----------|------------|------|
| B3   | Green | 560 nm | 10 m | NDWI / MNDWI numerator |
| B8   | NIR   | 842 nm | 10 m | NDWI denominator |
| B11  | SWIR1 | 1610 nm | 20 m | MNDWI denominator |
| SCL  | Scene Classification | — | 20 m | Cloud masking |

---

### 2. JRC Global Surface Water v1.4
| Property | Value |
|----------|-------|
| GEE Asset | `JRC/GSW1_4/GlobalSurfaceWater` |
| Spatial Resolution | 30 m |
| Temporal Coverage | 1984–2021 |
| Bands Used | `occurrence` (% of time observed as water) |
| Provider | Joint Research Centre (JRC) / Google |
| Access | [GEE Catalog](https://developers.google.com/earth-engine/datasets/catalog/JRC_GSW1_4_GlobalSurfaceWater) |
| Notes | Used as independent validation reference and for historical context. |

---

### 3. SRTM Digital Elevation Model (1 arc-second)
| Property | Value |
|----------|-------|
| GEE Asset | `USGS/SRTMGL1_003` |
| Spatial Resolution | ~30 m |
| Temporal Coverage | February 2000 (single acquisition) |
| Provider | NASA / USGS |
| Access | [GEE Catalog](https://developers.google.com/earth-engine/datasets/catalog/USGS_SRTMGL1_003) |
| Notes | Used for topographic context only (no masking applied). |

---

### 4. ESA WorldCover 2021 v200
| Property | Value |
|----------|-------|
| GEE Asset | `ESA/WorldCover/v200` |
| Spatial Resolution | 10 m |
| Temporal Coverage | 2021 |
| Provider | ESA |
| Access | [GEE Catalog](https://developers.google.com/earth-engine/datasets/catalog/ESA_WorldCover_v200) |
| Notes | Used for land cover context visualisation. Class 80 = permanent water bodies. |

---

## Area of Interest (AOI)

The AOI is defined programmatically in Script 01 (`01_GEE_explore_aoi.js`) as a bounding box:

| Parameter | Value |
|-----------|-------|
| Coordinate System | WGS84 (EPSG:4326) |
| Bounding Box | `[57.0°E, 43.0°N, 62.5°E, 47.0°N]` |
| Approximate Area | ~97,000 km² |
| Export CRS | EPSG:32640 (UTM Zone 40N) |

**Sub-regions:**

| Sub-region | Bounding Box | Description |
|------------|-------------|-------------|
| North Aral Sea | `[60.0°E, 45.8°N, 61.5°E, 46.9°N]` | Small (Kokaral) Sea — partially recovered |
| Western South Aral | `[57.5°E, 43.0°N, 59.5°E, 45.5°N]` | Remaining western lobe of South Aral |

---

## GEE Export Folder

All GEE exports are saved to: **`GEE_AralSea_Exports`** in your Google Drive.

After running the scripts, download the following files and place them in `data_processed/`:

| File | Source Script | Description |
|------|--------------|-------------|
| `water_area_monthly_2019_2024.csv` | Script 02 | Monthly water area per region |
| `water_area_north_aral_monthly.csv` | Script 02 | North Aral monthly (separate) |
| `water_area_south_aral_monthly.csv` | Script 02 | South Aral monthly (separate) |
| `water_area_seasonal_2019_2024.csv` | Script 03 | Seasonal + annual area per region |
| `change_stats_2019_2024.csv` | Script 04 | Change class areas |

GeoTIFFs from Scripts 03 and 04 should be placed in `outputs/classified/` and `outputs/change_map/` respectively.

---

## Notes on Data Quality

- **Cloud cover**: The Aral Sea region has relatively low cloud cover in summer (JJA), but winter months (DJF) can be problematic. The `scene_count` column in exported CSVs indicates how many scenes went into each monthly composite — treat months with fewer than 3 scenes with caution.
- **Salt flats**: The dry bed of the Aral Sea (Aralkum desert) contains large salt flat areas with high reflectance. MNDWI is more robust than NDWI in distinguishing these from water.
- **Ice cover**: North Aral Sea may be partially frozen in winter (Dec–Feb), causing underestimation of water area. SCL-based cloud masking may not correctly mask ice.
- **Processing baseline**: Sentinel-2 processing baseline 04.00 (introduced in 2022) introduced an offset in band reflectance. The `S2_SR_HARMONIZED` collection corrects for this — always use this collection.
