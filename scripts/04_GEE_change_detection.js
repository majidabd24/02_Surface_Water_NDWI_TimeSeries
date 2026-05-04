/**
 * =============================================================================
 * Script 04: Multi-Year Change Detection — Aral Sea Water Extent
 * Project: Surface Water Detection & Seasonal Monitoring
 * Author:  Majid
 * Date:    2024
 * Platform: Google Earth Engine Code Editor
 * =============================================================================
 *
 * PURPOSE:
 *   - Compare annual water masks across 2019–2024 to detect:
 *       (1) Permanent water loss (was water in 2019, dry in 2024)
 *       (2) Permanent water gain (was dry in 2019, water in 2024)
 *       (3) Stable water (water in both years)
 *       (4) Stable dry land (dry in both years)
 *   - Calculate area statistics for each change class
 *   - Create a 6-year water occurrence frequency map (0–100%)
 *   - Export: change detection GeoTIFF + frequency map + change stats CSV
 *
 * CHANGE CLASS ENCODING:
 *   0 = Stable dry land (no water in either year)
 *   1 = Permanent water (water in all comparison years)
 *   2 = Water gain  (newly appeared by 2024)
 *   3 = Water loss  (present in 2019, absent in 2024)
 *   4 = Seasonal/intermittent (present in some years, absent in others)
 *
 * =============================================================================
 */

// =============================================================================
// 1. AOI AND SETUP
// =============================================================================

var AOI       = ee.Geometry.Rectangle([57.0, 43.0, 62.5, 47.0]);
var northAral = ee.Geometry.Rectangle([60.0, 45.8, 61.5, 46.9]);
var southAral = ee.Geometry.Rectangle([57.5, 43.0, 59.5, 45.5]);

Map.centerObject(AOI, 7);

var THRESHOLD    = 0.0;   // MNDWI threshold for water classification
var EXPORT_SCALE = 20;    // metres

// =============================================================================
// 2. CLOUD MASKING AND INDEX FUNCTIONS
// =============================================================================

function maskS2clouds(image) {
  var scl = image.select('SCL');
  var mask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));
  return image.updateMask(mask)
              .divide(10000)
              .copyProperties(image, ['system:time_start', 'system:index']);
}

function addMNDWI(image) {
  return image.addBands(
    image.normalizedDifference(['B3', 'B11']).rename('MNDWI')
  );
}

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(AOI)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
  .map(maskS2clouds)
  .map(addMNDWI);

// =============================================================================
// 3. BUILD ANNUAL WATER MASKS (2019–2024)
// =============================================================================

/**
 * Generate annual water mask for a given year.
 * Uses summer composite (JJA: June–August) which typically gives best water
 * delineation in the Aral Sea region (low cloud, high evaporation season).
 * Also generates a full-year composite for comparison.
 */
function getAnnualWaterMask(year, useFullYear) {
  var start = useFullYear ? ee.Date.fromYMD(year, 1, 1) : ee.Date.fromYMD(year, 6, 1);
  var end   = useFullYear ? ee.Date.fromYMD(year + 1, 1, 1) : ee.Date.fromYMD(year, 9, 1);

  var composite = s2.filterDate(start, end).median().clip(AOI);
  var mndwi = composite.select('MNDWI');
  var waterMask = mndwi.gt(THRESHOLD).rename('water_' + year);

  // Morphological clean-up
  var kernel = ee.Kernel.circle({radius: 1, units: 'pixels'});
  var cleaned = waterMask.focal_min({kernel: kernel}).focal_max({kernel: kernel});

  return cleaned.byte().rename('water_' + year);
}

// Generate masks for all years (using full-year composites for robustness)
var water2019 = getAnnualWaterMask(2019, true);
var water2020 = getAnnualWaterMask(2020, true);
var water2021 = getAnnualWaterMask(2021, true);
var water2022 = getAnnualWaterMask(2022, true);
var water2023 = getAnnualWaterMask(2023, true);
var water2024 = getAnnualWaterMask(2024, true);

print('Annual water masks generated for 2019–2024.');

// =============================================================================
// 4. CHANGE DETECTION: 2019 vs 2024
// =============================================================================

/**
 * Change detection using a combined bitwise encoding:
 *   water2019 * 2 + water2024 * 1
 *
 *   Result 0 (00) = Dry in 2019 AND Dry in 2024  → Stable Dry
 *   Result 1 (01) = Dry in 2019 AND Wet in 2024  → Water Gain
 *   Result 2 (10) = Wet in 2019 AND Dry in 2024  → Water Loss
 *   Result 3 (11) = Wet in 2019 AND Wet in 2024  → Stable Water
 */
var changeMap = water2019.multiply(2).add(water2024).rename('change_class');

// Recode to match output class encoding
// 0 → 0 (stable dry), 1 → 2 (gain), 2 → 3 (loss), 3 → 1 (stable water)
var changeRemap = changeMap
  .remap([0, 1, 2, 3], [0, 2, 3, 1])
  .rename('change_class');

print('=== Change Classes ===');
print('0 = Stable Dry Land');
print('1 = Stable Water (wet in both 2019 & 2024)');
print('2 = Water Gain (new water by 2024)');
print('3 = Water Loss (water in 2019, dry in 2024)');

// =============================================================================
// 5. WATER OCCURRENCE FREQUENCY (2019–2024)
// =============================================================================

// Stack all annual water masks and compute fraction of years with water
var allMasks = ee.ImageCollection([
  water2019, water2020, water2021, water2022, water2023, water2024
]);

// Count how many years each pixel was classified as water (0–6)
var waterCount = allMasks.sum().rename('water_count_years');

// Convert to percentage (0–100%)
var waterFrequency = waterCount.divide(6).multiply(100).rename('water_frequency_pct');

print('Water occurrence frequency image created (0–100% across 2019–2024).');

// =============================================================================
// 6. AREA STATISTICS PER CHANGE CLASS
// =============================================================================

var pixelArea = ee.Image.pixelArea();

function getClassArea(changeImage, classValue, geometry, className) {
  var classMask = changeImage.eq(classValue);
  var area = classMask.multiply(pixelArea)
    .reduceRegion({
      reducer: ee.Reducer.sum(),
      geometry: geometry,
      scale: EXPORT_SCALE,
      maxPixels: 1e10,
      bestEffort: true
    }).get('change_class');
  print(className + ' area (km²) over AOI:',
        ee.Number(area).divide(1e6).format('%.2f'));
  return area;
}

var stableDryArea    = getClassArea(changeRemap, 0, AOI, 'Stable Dry Land');
var stableWaterArea  = getClassArea(changeRemap, 1, AOI, 'Stable Water');
var waterGainArea    = getClassArea(changeRemap, 2, AOI, 'Water Gain (2019→2024)');
var waterLossArea    = getClassArea(changeRemap, 3, AOI, 'Water Loss (2019→2024)');

// Net change
var netChange = ee.Number(waterGainArea).subtract(waterLossArea).divide(1e6);
print('Net water change 2019→2024 (km²):', netChange.format('%.2f'));

// Sub-region stats
print('--- North Aral Sub-region ---');
var northStableWater = getClassArea(changeRemap, 1, northAral, 'North — Stable Water');
var northWaterLoss   = getClassArea(changeRemap, 3, northAral, 'North — Water Loss');
var northWaterGain   = getClassArea(changeRemap, 2, northAral, 'North — Water Gain');

print('--- South Aral Sub-region ---');
var southStableWater = getClassArea(changeRemap, 1, southAral, 'South — Stable Water');
var southWaterLoss   = getClassArea(changeRemap, 3, southAral, 'South — Water Loss');
var southWaterGain   = getClassArea(changeRemap, 2, southAral, 'South — Water Gain');

// Export change stats as CSV
var changeStats = ee.FeatureCollection([
  ee.Feature(null, {region: 'Full_AOI',   change_class: 'Stable_Dry',    area_km2: ee.Number(stableDryArea).divide(1e6)}),
  ee.Feature(null, {region: 'Full_AOI',   change_class: 'Stable_Water',  area_km2: ee.Number(stableWaterArea).divide(1e6)}),
  ee.Feature(null, {region: 'Full_AOI',   change_class: 'Water_Gain',    area_km2: ee.Number(waterGainArea).divide(1e6)}),
  ee.Feature(null, {region: 'Full_AOI',   change_class: 'Water_Loss',    area_km2: ee.Number(waterLossArea).divide(1e6)}),
  ee.Feature(null, {region: 'North_Aral', change_class: 'Stable_Water',  area_km2: ee.Number(northStableWater).divide(1e6)}),
  ee.Feature(null, {region: 'North_Aral', change_class: 'Water_Gain',    area_km2: ee.Number(northWaterGain).divide(1e6)}),
  ee.Feature(null, {region: 'North_Aral', change_class: 'Water_Loss',    area_km2: ee.Number(northWaterLoss).divide(1e6)}),
  ee.Feature(null, {region: 'South_Aral', change_class: 'Stable_Water',  area_km2: ee.Number(southStableWater).divide(1e6)}),
  ee.Feature(null, {region: 'South_Aral', change_class: 'Water_Gain',    area_km2: ee.Number(southWaterGain).divide(1e6)}),
  ee.Feature(null, {region: 'South_Aral', change_class: 'Water_Loss',    area_km2: ee.Number(southWaterLoss).divide(1e6)})
]);

// =============================================================================
// 7. MAP VISUALISATION
// =============================================================================

// Individual year water masks
var waterVis   = {min: 0, max: 1, palette: ['#DEB887', '#1565C0']};
Map.addLayer(water2019, waterVis, 'Water Mask 2019');
Map.addLayer(water2024, waterVis, 'Water Mask 2024', false);

// Change map — 4-class colour scheme
// 0=Stable Dry, 1=Stable Water, 2=Water Gain, 3=Water Loss
var changeVis = {
  min: 0,
  max: 3,
  palette: [
    '#D2B48C',   // 0: Stable Dry Land — tan/brown
    '#1565C0',   // 1: Stable Water    — deep blue
    '#00C853',   // 2: Water Gain      — bright green
    '#D32F2F'    // 3: Water Loss      — red
  ]
};
Map.addLayer(changeRemap.clip(AOI), changeVis, 'Change Map 2019→2024');

// Water occurrence frequency (0-100%)
var frequencyVis = {
  min: 0,
  max: 100,
  palette: ['#FFFDE7', '#FFF176', '#81D4FA', '#1565C0', '#01579B']
};
Map.addLayer(waterFrequency.clip(AOI), frequencyVis, 'Water Occurrence Frequency % (2019-2024)', false);

// Change map legend (printed to console)
print('=== CHANGE MAP LEGEND ===');
print('Brown  (#D2B48C) = Stable Dry Land');
print('Blue   (#1565C0) = Stable Water (wet in both 2019 & 2024)');
print('Green  (#00C853) = Water Gain (became water by 2024)');
print('Red    (#D32F2F) = Water Loss (was water in 2019, dry in 2024)');

// =============================================================================
// 8. EXPORT TO GOOGLE DRIVE
// =============================================================================

// Change detection map
Export.image.toDrive({
  image: changeRemap,
  description: 'change_detection_2019_2024',
  folder: 'GEE_AralSea_Exports',
  fileNamePrefix: 'change_detection_2019_2024',
  region: AOI,
  scale: EXPORT_SCALE,
  crs: 'EPSG:32640',
  maxPixels: 1e10
});

// Water occurrence frequency map
Export.image.toDrive({
  image: waterFrequency,
  description: 'water_frequency_pct_2019_2024',
  folder: 'GEE_AralSea_Exports',
  fileNamePrefix: 'water_frequency_pct_2019_2024',
  region: AOI,
  scale: EXPORT_SCALE,
  crs: 'EPSG:32640',
  maxPixels: 1e10
});

// Change statistics CSV
Export.table.toDrive({
  collection: changeStats,
  description: 'change_stats_2019_2024',
  fileFormat: 'CSV',
  folder: 'GEE_AralSea_Exports',
  selectors: ['region', 'change_class', 'area_km2']
});

print('=== Export tasks ready. 3 exports queued (change map, frequency map, stats CSV). ===');

// =============================================================================
// END OF SCRIPT 04
// Next: Run 05_postprocessing_viz.py in Python with the exported CSVs
// =============================================================================
