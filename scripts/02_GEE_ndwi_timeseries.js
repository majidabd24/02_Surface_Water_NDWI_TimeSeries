/**
 * =============================================================================
 * Script 02: NDWI Monthly Time Series — Aral Sea Remnant (2019–2024)
 * Project: Surface Water Detection & Seasonal Monitoring
 * Author:  Majid
 * Date:    2024
 * Platform: Google Earth Engine Code Editor
 * =============================================================================
 *
 * PURPOSE:
 *   - Compute NDWI and MNDWI for each month from Jan 2019 to Dec 2024
 *   - Generate monthly median composites with cloud masking
 *   - Extract water area (km²) per month for both North and South Aral sub-regions
 *   - Export time series as CSV for Python post-processing (Script 05)
 *   - Display interactive NDWI time series chart in GEE console
 *
 * EXPORTS (run from Tasks tab after clicking Run):
 *   - water_area_monthly.csv  → Google Drive / GEE_AralSea_Exports/
 *   - ndwi_monthly_chart data → GEE console (screenshot manually)
 *
 * DEPENDENCIES: None (standalone script; copy AOI from Script 01 if preferred)
 * =============================================================================
 */

// =============================================================================
// 1. AOI AND SUB-REGIONS
// =============================================================================

var AOI         = ee.Geometry.Rectangle([57.0, 43.0, 62.5, 47.0]);
var northAral   = ee.Geometry.Rectangle([60.0, 45.8, 61.5, 46.9]);
var southAral   = ee.Geometry.Rectangle([57.5, 43.0, 59.5, 45.5]);

Map.centerObject(AOI, 7);

// =============================================================================
// 2. CLOUD MASKING FUNCTION (SCL-based)
// =============================================================================

function maskS2clouds(image) {
  var scl = image.select('SCL');
  var mask = scl.neq(3)   // cloud shadow
               .and(scl.neq(8))   // medium cloud
               .and(scl.neq(9))   // high cloud
               .and(scl.neq(10)); // cirrus
  return image.updateMask(mask)
              .divide(10000)
              .copyProperties(image, ['system:time_start', 'system:index']);
}

// =============================================================================
// 3. HELPER: COMPUTE NDWI AND MNDWI FROM A MASKED IMAGE
// =============================================================================

function addWaterIndices(image) {
  var ndwi  = image.normalizedDifference(['B3', 'B8']).rename('NDWI');
  var mndwi = image.normalizedDifference(['B3', 'B11']).rename('MNDWI');
  return image.addBands([ndwi, mndwi]);
}

// =============================================================================
// 4. LOAD, MASK, AND INDEX THE FULL COLLECTION
// =============================================================================

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(AOI)
  .filterDate('2019-01-01', '2024-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
  .map(maskS2clouds)
  .map(addWaterIndices);

print('Total cloud-masked scenes:', s2.size());

// =============================================================================
// 5. GENERATE MONTHLY MEDIAN COMPOSITES
// =============================================================================

// Build a list of year-month combinations
var startYear  = 2019;
var endYear    = 2024;
var monthList  = ee.List.sequence(1, 12);
var yearList   = ee.List.sequence(startYear, endYear);

// Single sequence: index 0–71 → compute year/month arithmetically
var yearMonthList = ee.List.sequence(0, 71).map(function(i) {
  i = ee.Number(i);
  var yr = ee.Number(startYear).add(i.divide(12).floor());
  var mo = i.mod(12).add(1);
  return ee.List([yr, mo]);
});


// Create monthly median composites
var monthlyComposites = ee.ImageCollection(
  yearMonthList.map(function(ym) {
    var yr = ee.Number(ee.List(ym).get(0));
    var mo = ee.Number(ee.List(ym).get(1));
    var start = ee.Date.fromYMD(yr, mo, 1);
    var end   = start.advance(1, 'month');
    var composite = s2.filterDate(start, end).median().clip(AOI);
    var sceneCount = s2.filterDate(start, end).size();
    // Attach metadata for time series extraction
    return composite
      .set('year',        yr)
      .set('month',       mo)
      .set('system:time_start', start.millis())
      .set('date_label',  start.format('YYYY-MM'))
      .set('scene_count', sceneCount);
  })
);

print('Monthly composites generated:', monthlyComposites.size());

// =============================================================================
// 6. EXTRACT WATER AREA PER MONTH (MNDWI THRESHOLD > 0.0)
// =============================================================================

// Pixel area image (m²)
var pixelArea = ee.Image.pixelArea();

/**
 * For a given geometry, compute:
 *   - mean NDWI and MNDWI
 *   - water area in km² (MNDWI > 0 threshold)
 *   - number of valid (unmasked) pixels
 *   - number of clear scenes used in composite
 */
function extractWaterStats(image, geometry, regionName) {
  var mndwi = image.select('MNDWI');
  var ndwi  = image.select('NDWI');

  // Binary water mask
  var waterMask = mndwi.gt(0.0);

  // Water area calculation
  var waterArea = waterMask.multiply(pixelArea)
    .reduceRegion({
      reducer: ee.Reducer.sum(),
      geometry: geometry,
      scale: 20,
      maxPixels: 1e10,
      bestEffort: true
    }).get('MNDWI');

  // Mean indices
  var meanMNDWI = mndwi.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: geometry,
    scale: 20,
    maxPixels: 1e10,
    bestEffort: true
  }).get('MNDWI');

  var meanNDWI = ndwi.reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: geometry,
    scale: 20,
    maxPixels: 1e10,
    bestEffort: true
  }).get('NDWI');

  return ee.Feature(null, {
    region:         regionName,
    year:           image.get('year'),
    month:          image.get('month'),
    date:           image.get('date_label'),
    scene_count:    image.get('scene_count'),
    water_area_km2: ee.Number(waterArea).divide(1e6),
    mean_MNDWI:     meanMNDWI,
    mean_NDWI:      meanNDWI
  });
}

// Extract stats for full AOI, North Aral, and South Aral separately
var statsFullAOI = monthlyComposites.map(function(img) {
  return extractWaterStats(img, AOI, 'Full_AOI');
});

var statsNorthAral = monthlyComposites.map(function(img) {
  return extractWaterStats(img, northAral, 'North_Aral');
});

var statsSouthAral = monthlyComposites.map(function(img) {
  return extractWaterStats(img, southAral, 'South_Aral');
});

// Merge all into one FeatureCollection
var allStats = statsFullAOI.merge(statsNorthAral).merge(statsSouthAral);

print('=== Sample Monthly Stats (first 10 rows) ===');
print(allStats.limit(10));

// =============================================================================
// 7. INTERACTIVE CHARTS IN GEE CONSOLE
// =============================================================================

// --- MNDWI Mean Time Series (Full AOI) ---
var mndwiChart = ui.Chart.feature.byFeature({
  features: statsFullAOI,
  xProperty: 'date',
  yProperties: ['mean_MNDWI']
})
.setChartType('LineChart')
.setOptions({
  title: 'Monthly Mean MNDWI — Aral Sea Basin (2019–2024)',
  hAxis: {title: 'Month', slantedText: true},
  vAxis: {title: 'Mean MNDWI', viewWindow: {min: -0.3, max: 0.6}},
  lineWidth: 2,
  pointSize: 4,
  colors: ['#2196F3'],
  series: {0: {labelInLegend: 'MNDWI (full AOI)'}},
  legend: {position: 'bottom'}
});
print(mndwiChart);

// --- Water Area Time Series by Region ---
var waterAreaChartNorth = ui.Chart.feature.byFeature({
  features: statsNorthAral,
  xProperty: 'date',
  yProperties: ['water_area_km2']
})
.setChartType('LineChart')
.setOptions({
  title: 'Monthly Water Area — North Aral Sea (km²)',
  hAxis: {title: 'Month', slantedText: true},
  vAxis: {title: 'Water Area (km²)', viewWindow: {min: 0}},
  lineWidth: 2,
  pointSize: 4,
  colors: ['#1565C0'],
  legend: {position: 'bottom'}
});
print(waterAreaChartNorth);

var waterAreaChartSouth = ui.Chart.feature.byFeature({
  features: statsSouthAral,
  xProperty: 'date',
  yProperties: ['water_area_km2']
})
.setChartType('LineChart')
.setOptions({
  title: 'Monthly Water Area — Western South Aral Sea (km²)',
  hAxis: {title: 'Month', slantedText: true},
  vAxis: {title: 'Water Area (km²)', viewWindow: {min: 0}},
  lineWidth: 2,
  pointSize: 4,
  colors: ['#388E3C'],
  legend: {position: 'bottom'}
});
print(waterAreaChartSouth);

// =============================================================================
// 8. DISPLAY EXAMPLE MONTHLY COMPOSITES ON MAP
// =============================================================================

var ndwiVis = {min: -0.4, max: 0.7, palette: ['#8B4513', '#DEB887', '#FFFACD', '#87CEEB', '#1565C0']};

// Show July composite for selected years
var july2019 = monthlyComposites.filter(ee.Filter.and(
  ee.Filter.eq('year', 2019), ee.Filter.eq('month', 7))).first();
var july2024 = monthlyComposites.filter(ee.Filter.and(
  ee.Filter.eq('year', 2024), ee.Filter.eq('month', 7))).first();

Map.addLayer(july2019.select('MNDWI'), ndwiVis, 'MNDWI July 2019');
Map.addLayer(july2024.select('MNDWI'), ndwiVis, 'MNDWI July 2024', false);

// True colour comparison
var trueColorVis = {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.3, gamma: 1.4};
Map.addLayer(july2019, trueColorVis, 'True Colour July 2019', false);
Map.addLayer(july2024, trueColorVis, 'True Colour July 2024', false);

// =============================================================================
// 9. EXPORT MONTHLY STATS AS CSV
// =============================================================================

Export.table.toDrive({
  collection: allStats,
  description: 'water_area_monthly_2019_2024',
  fileFormat: 'CSV',
  folder: 'GEE_AralSea_Exports',
  selectors: ['region', 'year', 'month', 'date', 'scene_count',
              'water_area_km2', 'mean_MNDWI', 'mean_NDWI']
});

// Separate exports per region for clarity
Export.table.toDrive({
  collection: statsNorthAral,
  description: 'water_area_north_aral_monthly',
  fileFormat: 'CSV',
  folder: 'GEE_AralSea_Exports',
  selectors: ['region', 'year', 'month', 'date', 'scene_count',
              'water_area_km2', 'mean_MNDWI', 'mean_NDWI']
});

Export.table.toDrive({
  collection: statsSouthAral,
  description: 'water_area_south_aral_monthly',
  fileFormat: 'CSV',
  folder: 'GEE_AralSea_Exports',
  selectors: ['region', 'year', 'month', 'date', 'scene_count',
              'water_area_km2', 'mean_MNDWI', 'mean_NDWI']
});

print('=== Export tasks ready. Go to Tasks tab and click Run for each export. ===');

// =============================================================================
// END OF SCRIPT 02
// Next: Run 03_GEE_water_classification.js for binary water masks & GeoTIFF export
// =============================================================================
