/**
 * =============================================================================
 * Script 03: Water Binary Classification & Seasonal GeoTIFF Export
 * Project: Surface Water Detection & Seasonal Monitoring
 * Author:  Majid
 * Date:    2024
 * Platform: Google Earth Engine Code Editor
 * =============================================================================
 *
 * PURPOSE:
 *   - Apply MNDWI threshold to classify each pixel as Water (1) or Non-Water (0)
 *   - Generate seasonal composites (DJF, MAM, JJA, SON) per year (2019–2024)
 *   - Apply post-classification morphological refinement (erosion/dilation)
 *   - Calculate water area statistics per season and export to CSV
 *   - Export classified GeoTIFFs to Google Drive for use in QGIS/ArcGIS
 *
 * EXPORTS:
 *   - Seasonal classified GeoTIFFs (water_classified_<YEAR>_<SEASON>.tif)
 *   - Annual classified GeoTIFFs (water_classified_<YEAR>_annual.tif)
 *   - water_area_seasonal.csv — area statistics per season per year
 *
 * NOTE ON THRESHOLD:
 *   MNDWI > 0.0 is used as the primary threshold (standard for arid/semi-arid
 *   environments). A sensitivity test at 0.1 and -0.1 is included for validation.
 * =============================================================================
 */

// =============================================================================
// 1. AOI AND PARAMETERS
// =============================================================================

var AOI       = ee.Geometry.Rectangle([57.0, 43.0, 62.5, 47.0]);
var northAral = ee.Geometry.Rectangle([60.0, 45.8, 61.5, 46.9]);
var southAral = ee.Geometry.Rectangle([57.5, 43.0, 59.5, 45.5]);

// Classification threshold (MNDWI > threshold = Water)
var THRESHOLD = 0.0;

// Export resolution (metres) — 20m matches S2 SWIR bands
var EXPORT_SCALE = 20;

// Seasons: [name, start_month, end_month]
var SEASONS = [
  {name: 'DJF', label: 'Winter (Dec-Feb)',   startM: 12, endM: 2},
  {name: 'MAM', label: 'Spring (Mar-May)',    startM: 3,  endM: 5},
  {name: 'JJA', label: 'Summer (Jun-Aug)',    startM: 6,  endM: 8},
  {name: 'SON', label: 'Autumn (Sep-Nov)',    startM: 9,  endM: 11}
];

Map.centerObject(AOI, 7);

// =============================================================================
// 2. CLOUD MASKING & INDEX COMPUTATION
// =============================================================================

function maskS2clouds(image) {
  var scl = image.select('SCL');
  var mask = scl.neq(3).and(scl.neq(8)).and(scl.neq(9)).and(scl.neq(10));
  return image.updateMask(mask)
              .divide(10000)
              .copyProperties(image, ['system:time_start', 'system:index']);
}

function addMNDWI(image) {
  var mndwi = image.normalizedDifference(['B3', 'B11']).rename('MNDWI');
  var ndwi  = image.normalizedDifference(['B3', 'B8']).rename('NDWI');
  return image.addBands([mndwi, ndwi]);
}

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(AOI)
  .filterDate('2019-01-01', '2024-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
  .map(maskS2clouds)
  .map(addMNDWI);

// =============================================================================
// 3. WATER CLASSIFICATION FUNCTION
// =============================================================================

/**
 * Classify a composite MNDWI image into binary water/non-water.
 * Applies morphological operations to reduce salt-and-pepper noise.
 *
 * @param {ee.Image} composite  - image with MNDWI band
 * @param {number}   threshold  - MNDWI threshold (default 0.0)
 * @returns {ee.Image} - binary image: 1 = water, 0 = non-water
 */
function classifyWater(composite, threshold) {
  var thresh = threshold !== undefined ? threshold : THRESHOLD;
  var waterRaw = composite.select('MNDWI').gt(thresh).rename('water');

  // Morphological erosion (1 pixel, kernel r=1) to remove isolated pixels
  var kernel = ee.Kernel.circle({radius: 1, units: 'pixels'});
  var waterEroded  = waterRaw.focal_min({kernel: kernel, iterations: 1});
  var waterCleaned = waterEroded.focal_max({kernel: kernel, iterations: 1});

    return waterCleaned
    .byte()
    .rename('water_classified')
    .set('system:time_start', composite.get('system:time_start'));

}

// =============================================================================
// 4. GENERATE SEASONAL COMPOSITES PER YEAR
// =============================================================================

var pixelArea = ee.Image.pixelArea();
var years = [2019, 2020, 2021, 2022, 2023, 2024];
var allSeasonalStats = [];

// Helper: compute water area for a classified image within a geometry
function computeWaterArea(classifiedImage, geometry) {
  return classifiedImage.select('water_classified')
    .multiply(pixelArea)
    .reduceRegion({
      reducer: ee.Reducer.sum(),
      geometry: geometry,
      scale: EXPORT_SCALE,
      maxPixels: 1e10,
      bestEffort: true
    }).get('water_classified');
}

// DJF requires special date handling (Dec of prev year → Feb of current year)
function getSeasonalComposite(year, season) {
  var start, end;
  if (season.name === 'DJF') {
    start = ee.Date.fromYMD(year - 1, 12, 1);
    end   = ee.Date.fromYMD(year, 3, 1);
  } else {
    start = ee.Date.fromYMD(year, season.startM, 1);
    end   = ee.Date.fromYMD(year, season.endM + 1, 1);
  }
  return s2.filterDate(start, end).median().clip(AOI)
    .set('year', year)
    .set('season', season.name)
    .set('date_label', year + '_' + season.name);
}

// Build annual median composite (full year)
function getAnnualComposite(year) {
  return s2
    .filterDate(ee.Date.fromYMD(year, 1, 1), ee.Date.fromYMD(year + 1, 1, 1))
    .median()
    .clip(AOI)
    .set('year', year)
    .set('season', 'Annual');
}

// =============================================================================
// 5. LOOP OVER YEARS AND SEASONS — CLASSIFY AND EXPORT
// =============================================================================

years.forEach(function(year) {

  // --- Annual composite ---
  var annualComposite    = getAnnualComposite(year);
  var annualClassified   = classifyWater(annualComposite);
  var annualWaterAreaFull  = computeWaterArea(annualClassified, AOI);
  var annualWaterAreaNorth = computeWaterArea(annualClassified, northAral);
  var annualWaterAreaSouth = computeWaterArea(annualClassified, southAral);

  // Map display
  var waterVis = {min: 0, max: 1, palette: ['#DEB887', '#1565C0']};
  Map.addLayer(annualClassified, waterVis, 'Water ' + year + ' (Annual)', year === 2024);

  // Export annual GeoTIFF
  Export.image.toDrive({
    image: annualClassified,
    description: 'water_classified_' + year + '_annual',
    folder: 'GEE_AralSea_Exports',
    fileNamePrefix: 'water_classified_' + year + '_annual',
    region: AOI,
    scale: EXPORT_SCALE,
    crs: 'EPSG:32640',   // UTM Zone 40N — appropriate for Aral Sea region
    maxPixels: 1e10
  });

  // Collect stats feature
  allSeasonalStats.push(ee.Feature(null, {
    year:           year,
    season:         'Annual',
    water_km2_full: ee.Number(annualWaterAreaFull).divide(1e6),
    water_km2_north: ee.Number(annualWaterAreaNorth).divide(1e6),
    water_km2_south: ee.Number(annualWaterAreaSouth).divide(1e6)
  }));

  // --- Seasonal composites ---
  SEASONS.forEach(function(season) {
    var composite  = getSeasonalComposite(year, season);
    var classified = classifyWater(composite);

    var waterAreaFull  = computeWaterArea(classified, AOI);
    var waterAreaNorth = computeWaterArea(classified, northAral);
    var waterAreaSouth = computeWaterArea(classified, southAral);

    // Export seasonal GeoTIFF
    Export.image.toDrive({
      image: classified,
      description: 'water_classified_' + year + '_' + season.name,
      folder: 'GEE_AralSea_Exports',
      fileNamePrefix: 'water_classified_' + year + '_' + season.name,
      region: AOI,
      scale: EXPORT_SCALE,
      crs: 'EPSG:32640',
      maxPixels: 1e10
    });

    allSeasonalStats.push(ee.Feature(null, {
      year:            year,
      season:          season.name,
      water_km2_full:  ee.Number(waterAreaFull).divide(1e6),
      water_km2_north: ee.Number(waterAreaNorth).divide(1e6),
      water_km2_south: ee.Number(waterAreaSouth).divide(1e6)
    }));
  });
});

// =============================================================================
// 6. THRESHOLD SENSITIVITY TEST (2022 annual — example year)
// =============================================================================

var composite2022 = getAnnualComposite(2022);

var thresholds = [-0.1, 0.0, 0.1];
thresholds.forEach(function(t) {
  var classified = classifyWater(composite2022, t);
  var area = ee.Number(computeWaterArea(classified, AOI)).divide(1e6);
  print('Threshold ' + t + ' → estimated water area (km²):', area);
  Map.addLayer(classified, {min: 0, max: 1, palette: ['#DEB887', '#1565C0']},
    'Sensitivity t=' + t + ' (2022)', false);
});

// =============================================================================
// 7. VISUALISE NDWI COMPOSITE WITH CLASSIFICATION OVERLAY
// =============================================================================

var mndwiVis  = {min: -0.4, max: 0.7, palette: ['#8B4513', '#DEB887', '#FFFACD', '#87CEEB', '#1565C0']};

var annualComp2024 = getAnnualComposite(2024);
var classified2024 = classifyWater(annualComp2024);

Map.addLayer(annualComp2024.select('MNDWI'), mndwiVis,   'MNDWI 2024 (Annual Composite)');
Map.addLayer(classified2024, {min:0, max:1, palette:['#DEB887','#1565C0']}, 'Water Classified 2024 (Annual)');

// Add AOI borders
Map.addLayer(ee.Image().paint(AOI, 1, 2),       {palette: ['#FF0000']}, 'Full AOI boundary');
Map.addLayer(ee.Image().paint(northAral, 1, 2), {palette: ['#0000FF']}, 'North Aral boundary', false);
Map.addLayer(ee.Image().paint(southAral, 1, 2), {palette: ['#00AA00']}, 'South Aral boundary', false);

// =============================================================================
// 8. EXPORT SEASONAL STATS AS CSV
// =============================================================================

var statsCollection = ee.FeatureCollection(allSeasonalStats);
print('=== Seasonal Stats Sample ===');
print(statsCollection.limit(12));

Export.table.toDrive({
  collection: statsCollection,
  description: 'water_area_seasonal_2019_2024',
  fileFormat: 'CSV',
  folder: 'GEE_AralSea_Exports',
  selectors: ['year', 'season', 'water_km2_full', 'water_km2_north', 'water_km2_south']
});

print('=== All export tasks queued. Go to Tasks tab and run each one. ===');
print('Expected exports: 6 annual + 24 seasonal GeoTIFFs + 1 stats CSV');

// =============================================================================
// END OF SCRIPT 03
// Next: Run 04_GEE_change_detection.js for multi-year change analysis
// =============================================================================
