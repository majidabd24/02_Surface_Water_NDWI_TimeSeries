/**
 * =============================================================================
 * Script 01: AOI Definition & Sentinel-2 Data Exploration
 * Project: Surface Water Detection — Aral Sea Remnant
 * Author:  Majid
 * Date:    2024
 * Platform: Google Earth Engine Code Editor
 * =============================================================================
 *
 * PURPOSE:
 *   - Define and visualise the Area of Interest (AOI) for the Aral Sea basin
 *   - Explore Sentinel-2 SR imagery availability (cloud cover, scene count)
 *   - Inspect band statistics and display representative composites
 *   - Export AOI boundary as GeoJSON for use in subsequent scripts
 *
 * HOW TO RUN:
 *   1. Paste this script into the GEE Code Editor
 *   2. Click Run — the map will centre on the AOI and layers will be added
 *   3. Use the Tasks tab to export the AOI geometry if needed
 * =============================================================================
 */

// =============================================================================
// 1. DEFINE AREA OF INTEREST
// =============================================================================

// Bounding box covering the full former Aral Sea basin
// Includes: North Aral Sea (Kazakhstan), Western South Aral (Uzbekistan border)
var AOI = ee.Geometry.Rectangle([57.0, 43.0, 62.5, 47.0]);

// Sub-regions for targeted analysis
var northAralSea = ee.Geometry.Rectangle([60.0, 45.8, 61.5, 46.9]);  // Small (North) Aral
var southAralSea = ee.Geometry.Rectangle([57.5, 43.0, 59.5, 45.5]);  // Western South Aral

// Display AOI on map
Map.centerObject(AOI, 7);
Map.addLayer(AOI, {color: 'FF0000'}, 'Full AOI (Aral Sea Basin)', false);
Map.addLayer(northAralSea, {color: '0000FF'}, 'North Aral Sea ROI', false);
Map.addLayer(southAralSea, {color: '00AA00'}, 'South Aral Sea ROI', false);

print('=== AOI Information ===');
print('Full AOI area (km²):', AOI.area().divide(1e6));
print('North Aral sub-region area (km²):', northAralSea.area().divide(1e6));
print('South Aral sub-region area (km²):', southAralSea.area().divide(1e6));

// =============================================================================
// 2. LOAD SENTINEL-2 SR HARMONIZED COLLECTION
// =============================================================================

// Load the full Sentinel-2 Surface Reflectance Harmonized collection
// S2_SR_HARMONIZED ensures consistent processing across baseline changes
var s2Collection = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(AOI)
  .filterDate('2019-01-01', '2024-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 80));  // pre-filter very cloudy scenes

print('=== Sentinel-2 Collection Overview ===');
print('Total scenes (2019–2024, <80% cloud):', s2Collection.size());

// Scene count per year
var years = ee.List.sequence(2019, 2024);
var sceneCountByYear = years.map(function(yr) {
  var start = ee.Date.fromYMD(yr, 1, 1);
  var end   = ee.Date.fromYMD(yr, 12, 31);
  var count = s2Collection.filterDate(start, end).size();
  return ee.Feature(null, {year: yr, scene_count: count});
});
print('Scene count per year:', ee.FeatureCollection(sceneCountByYear));

// Monthly scene count (useful to identify data-sparse months)
var months = ee.List.sequence(1, 12);
var sceneCountByMonth = months.map(function(m) {
  var count = s2Collection.filter(ee.Filter.calendarRange(m, m, 'month')).size();
  return ee.Feature(null, {month: m, scene_count: count});
});
print('Scene count per calendar month (2019–2024):', ee.FeatureCollection(sceneCountByMonth));

// =============================================================================
// 3. CLOUD MASKING FUNCTION
// =============================================================================

/**
 * Cloud and shadow masking using the Scene Classification Layer (SCL band).
 * SCL values masked out:
 *   3  = Cloud shadow
 *   8  = Cloud medium probability
 *   9  = Cloud high probability
 *   10 = Cirrus
 */
function maskS2clouds(image) {
  var scl = image.select('SCL');
  var cloudShadowMask = scl.neq(3);   // not cloud shadow
  var cloudMedMask    = scl.neq(8);   // not medium cloud
  var cloudHighMask   = scl.neq(9);   // not high cloud
 var cirrusMask      = scl.neq(10);  // not cirrus
  var combinedMask = cloudShadowMask
    .and(cloudMedMask)
    .and(cloudHighMask)
    .and(cirrusMask);
  // Scale reflectance bands from digital numbers (0–10000) to [0, 1]
  return image.updateMask(combinedMask)
              .divide(10000)
              .copyProperties(image, ['system:time_start', 'system:index']);
}

// Apply cloud masking to full collection
var s2Masked = s2Collection.map(maskS2clouds);

// =============================================================================
// 4. CREATE REPRESENTATIVE COMPOSITES FOR VISUAL INSPECTION
// =============================================================================

// Full period median composite (2019–2024)
var medianComposite = s2Masked.median().clip(AOI);

// Single-year composites for visual comparison
var composite2019 = s2Masked.filterDate('2019-01-01', '2019-12-31').median().clip(AOI);
var composite2022 = s2Masked.filterDate('2022-01-01', '2022-12-31').median().clip(AOI);
var composite2024 = s2Masked.filterDate('2024-01-01', '2024-12-31').median().clip(AOI);

// Visualisation parameters
var trueColorVis = {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3, gamma: 1.4};
var falseColorVis = {bands: ['B8', 'B4', 'B3'], min: 0, max: 0.4, gamma: 1.3};  // NIR-R-G

Map.addLayer(medianComposite, trueColorVis, 'True Colour Median 2019-2024');
Map.addLayer(medianComposite, falseColorVis, 'False Colour (NIR) Median 2019-2024', false);
Map.addLayer(composite2019, trueColorVis, 'True Colour 2019', false);
Map.addLayer(composite2024, trueColorVis, 'True Colour 2024', false);

// =============================================================================
// 5. COMPUTE AND DISPLAY NDWI / MNDWI FOR EXPLORATION
// =============================================================================

// NDWI  = (B3 − B8)  / (B3 + B8)   — McFeeters 1996
// MNDWI = (B3 − B11) / (B3 + B11)  — Xu 2006
var ndwi  = medianComposite.normalizedDifference(['B3', 'B8']).rename('NDWI');
var mndwi = medianComposite.normalizedDifference(['B3', 'B11']).rename('MNDWI');

var waterIndexVis = {min: -0.5, max: 0.8, palette: ['#8B4513', '#DEB887', '#FFFFCC', '#87CEEB', '#0000CD']};

Map.addLayer(ndwi,  waterIndexVis, 'NDWI Median 2019-2024');
Map.addLayer(mndwi, waterIndexVis, 'MNDWI Median 2019-2024', false);

// =============================================================================
// 6. BAND STATISTICS WITHIN AOI
// =============================================================================

var bandStats = medianComposite.select(['B3', 'B4', 'B8', 'B11']).reduceRegion({
  reducer: ee.Reducer.mean().combine({reducer2: ee.Reducer.stdDev(), sharedInputs: true}),
  geometry: AOI,
  scale: 100,
  maxPixels: 1e9
});
print('=== Band Statistics (Median Composite) ===');
print('Mean & StdDev per band over AOI:', bandStats);

var ndwiStats = ndwi.reduceRegion({
  reducer: ee.Reducer.minMax().combine({reducer2: ee.Reducer.mean(), sharedInputs: true}),
  geometry: AOI,
  scale: 100,
  maxPixels: 1e9
});
print('=== NDWI Statistics over AOI ===');
print('NDWI min / mean / max:', ndwiStats);

var mndwiStats = mndwi.reduceRegion({
  reducer: ee.Reducer.minMax().combine({reducer2: ee.Reducer.mean(), sharedInputs: true}),
  geometry: AOI,
  scale: 100,
  maxPixels: 1e9
});
print('=== MNDWI Statistics over AOI ===');
print('MNDWI min / mean / max:', mndwiStats);

// =============================================================================
// 7. COMPARE WITH JRC GLOBAL SURFACE WATER (VALIDATION LAYER)
// =============================================================================

// Load JRC Global Surface Water — occurrence layer (0-100%)
var jrcOccurrence = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('occurrence')
  .clip(AOI);

var jrcVis = {min: 0, max: 100, palette: ['#FFFFFF', '#ADD8E6', '#0000FF']};
Map.addLayer(jrcOccurrence, jrcVis, 'JRC Global Surface Water Occurrence (1984-2021)', false);

print('=== JRC Reference Layer ===');
print('JRC Mean water occurrence (%):', jrcOccurrence.reduceRegion({
  reducer: ee.Reducer.mean(),
  geometry: AOI,
  scale: 100,
  maxPixels: 1e9
}));

// =============================================================================
// 8. EXPORT AOI AS GeoJSON (optional — run from Tasks tab)
// =============================================================================

Export.table.toDrive({
  collection: ee.FeatureCollection([ee.Feature(AOI, {name: 'Aral_Sea_Basin_AOI'})]),
  description: 'aoi_aral_sea_basin',
  fileFormat: 'GeoJSON',
  folder: 'GEE_AralSea_Exports'
});

Export.table.toDrive({
  collection: ee.FeatureCollection([
    ee.Feature(northAralSea, {name: 'North_Aral_Sea'}),
    ee.Feature(southAralSea, {name: 'Western_South_Aral_Sea'})
  ]),
  description: 'aoi_aral_sea_subregions',
  fileFormat: 'GeoJSON',
  folder: 'GEE_AralSea_Exports'
});

// =============================================================================
// END OF SCRIPT 01
// Next: Run 02_GEE_ndwi_timeseries.js for monthly time series analysis
// =============================================================================
