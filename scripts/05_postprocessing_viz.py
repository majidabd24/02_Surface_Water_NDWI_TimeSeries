"""
=============================================================================
Script 05: Post-Processing & Visualisation
Project: Surface Water Detection — Aral Sea Remnant (2019–2024)
Author:  Majid
Date:    2024
=============================================================================

PURPOSE:
    - Read exported CSV files from GEE (Scripts 02 & 03)
    - Clean and reshape data for analysis
    - Compute summary statistics (min, max, mean, trend)
    - Generate publication-quality figures:
        1. Monthly water area time series (full AOI + sub-regions)
        2. Seasonal variability bar chart (by season across years)
        3. Year-on-year comparison (annual water area)
        4. Change detection summary bar chart
    - Save all figures to ../figures/

DEPENDENCIES:
    pip install pandas matplotlib seaborn scipy numpy

INPUT FILES (place in ../data_processed/ after downloading from GDrive):
    - water_area_monthly_2019_2024.csv   (from Script 02)
    - water_area_seasonal_2019_2024.csv  (from Script 03)
    - change_stats_2019_2024.csv         (from Script 04)

OUTPUT FIGURES (saved to ../figures/):
    - ndwi_timeseries_monthly.png   (with DJF snow-contamination shading)
    - seasonal_variability.png      (DJF bars hatched as unreliable)
    - annual_water_area.png
    - change_detection_summary.png
    - summer_water_trend_jja.png    (JJA-only clean signal — best for portfolio/LinkedIn)

DATA QUALITY NOTE:
    Winter months (Dec–Feb / DJF) show anomalously high water area values due to
    snow and ice on the surrounding desert being misclassified as water by MNDWI.
    This is a known limitation in cold arid environments. All trend calculations
    are performed on snow-free months (MAM + JJA + SON) only. DJF data is retained
    in the time series for transparency but is visually flagged as unreliable.

USAGE:
    cd 02_Surface_Water_NDWI_TimeSeries/
    python scripts/05_postprocessing_viz.py
=============================================================================
"""

import os
import sys
import warnings
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import seaborn as sns
from scipy import stats
from pathlib import Path

warnings.filterwarnings('ignore')

# =============================================================================
# 0. PATHS & CONFIGURATION
# =============================================================================

# Resolve paths relative to the script location
SCRIPT_DIR  = Path(__file__).parent.resolve()
PROJECT_DIR = SCRIPT_DIR.parent

DATA_DIR    = PROJECT_DIR / 'data_processed'
FIGURES_DIR = PROJECT_DIR / 'figures'
FIGURES_DIR.mkdir(parents=True, exist_ok=True)

# --- Matplotlib style ---
plt.rcParams.update({
    'figure.dpi':        150,
    'font.family':       'DejaVu Sans',
    'font.size':         11,
    'axes.titlesize':    13,
    'axes.labelsize':    11,
    'axes.spines.top':   False,
    'axes.spines.right': False,
    'axes.grid':         True,
    'grid.alpha':        0.3,
    'legend.frameon':    False,
    'savefig.bbox':      'tight',
    'savefig.dpi':       200,
})

# Colour palette
COLOURS = {
    'full_aoi':   '#37474F',
    'north_aral': '#1565C0',
    'south_aral': '#2E7D32',
    'trend':      '#D32F2F',
    'DJF':        '#90CAF9',
    'MAM':        '#A5D6A7',
    'JJA':        '#FFCC80',
    'SON':        '#CE93D8',
    'stable_dry': '#D2B48C',
    'stable_w':   '#1565C0',
    'gain':       '#00C853',
    'loss':       '#D32F2F',
}

SEASON_LABELS = {'DJF': 'Winter (DJF)', 'MAM': 'Spring (MAM)',
                 'JJA': 'Summer (JJA)', 'SON': 'Autumn (SON)'}

# =============================================================================
# 1. LOAD DATA
# =============================================================================

def load_monthly_data(filepath):
    """Load and preprocess monthly water area CSV from GEE Script 02."""
    if not filepath.exists():
        print(f"[WARNING] Monthly CSV not found: {filepath}")
        print("  -> Generating synthetic demo data for illustration.")
        return _generate_demo_monthly()
    df = pd.read_csv(filepath)
    df['date'] = pd.to_datetime(df['date'], format='%Y-%m')
    df['water_area_km2'] = pd.to_numeric(df['water_area_km2'], errors='coerce')
    df['mean_MNDWI'] = pd.to_numeric(df['mean_MNDWI'], errors='coerce')
    df = df.dropna(subset=['water_area_km2'])
    return df


def load_seasonal_data(filepath):
    """Load and preprocess seasonal water area CSV from GEE Script 03."""
    if not filepath.exists():
        print(f"[WARNING] Seasonal CSV not found: {filepath}")
        return _generate_demo_seasonal()
    df = pd.read_csv(filepath)
    df['year'] = df['year'].astype(int)
    for col in ['water_km2_full', 'water_km2_north', 'water_km2_south']:
        df[col] = pd.to_numeric(df[col], errors='coerce')
    return df


def load_change_data(filepath):
    """Load change detection stats CSV from GEE Script 04."""
    if not filepath.exists():
        print(f"[WARNING] Change stats CSV not found: {filepath}")
        return _generate_demo_change()
    df = pd.read_csv(filepath)
    df['area_km2'] = pd.to_numeric(df['area_km2'], errors='coerce')
    return df


# --- Demo data generators (used if CSVs not yet downloaded from GEE) ---

def _generate_demo_monthly():
    """Synthetic demo data based on approximate Aral Sea dynamics."""
    months = pd.date_range('2019-01', '2024-12', freq='MS')
    records = []
    for region, base_north, base_south in [
        ('North_Aral',       2300, 0),
        ('South_Aral',       0,    1100),
        ('Full_AOI',         2300, 1100),
    ]:
        for m in months:
            seasonal = 150 * np.sin(2 * np.pi * (m.month - 4) / 12)
            trend    = -8 * (m.year - 2019 + m.month / 12)
            noise    = np.random.normal(0, 40)
            base     = base_north if 'North' in region else (base_south if 'South' in region else base_north + base_south)
            area     = max(0, base + seasonal + trend + noise)
            records.append({'region': region, 'date': m, 'year': m.year,
                            'month': m.month, 'water_area_km2': area,
                            'mean_MNDWI': 0.25 + 0.1 * np.sin(2 * np.pi * (m.month - 4) / 12)})
    return pd.DataFrame(records)


def _generate_demo_seasonal():
    seasons = ['Annual', 'DJF', 'MAM', 'JJA', 'SON']
    records = []
    for yr in range(2019, 2025):
        for s in seasons:
            trend = -15 * (yr - 2019)
            records.append({
                'year': yr, 'season': s,
                'water_km2_full':  3400 + trend + np.random.normal(0, 60),
                'water_km2_north': 2300 + trend * 0.2 + np.random.normal(0, 30),
                'water_km2_south': 1100 + trend * 0.8 + np.random.normal(0, 40),
            })
    return pd.DataFrame(records)


def _generate_demo_change():
    return pd.DataFrame([
        {'region': 'Full_AOI',   'change_class': 'Stable_Dry',   'area_km2': 38000},
        {'region': 'Full_AOI',   'change_class': 'Stable_Water',  'area_km2':  2100},
        {'region': 'Full_AOI',   'change_class': 'Water_Gain',    'area_km2':   180},
        {'region': 'Full_AOI',   'change_class': 'Water_Loss',    'area_km2':   420},
        {'region': 'North_Aral', 'change_class': 'Stable_Water',  'area_km2':  1850},
        {'region': 'North_Aral', 'change_class': 'Water_Gain',    'area_km2':    80},
        {'region': 'North_Aral', 'change_class': 'Water_Loss',    'area_km2':   100},
        {'region': 'South_Aral', 'change_class': 'Stable_Water',  'area_km2':   250},
        {'region': 'South_Aral', 'change_class': 'Water_Gain',    'area_km2':   100},
        {'region': 'South_Aral', 'change_class': 'Water_Loss',    'area_km2':   320},
    ])


# =============================================================================
# 2. STATISTICS HELPERS
# =============================================================================

def compute_trend(series, x_numeric=None):
    """Linear trend via ordinary least squares. Returns slope, intercept, r², p-value."""
    if x_numeric is None:
        x_numeric = np.arange(len(series))
    mask = ~np.isnan(series)
    if mask.sum() < 3:
        return None
    slope, intercept, r, p, _ = stats.linregress(x_numeric[mask], series[mask])
    return {'slope': slope, 'intercept': intercept, 'r2': r**2, 'p': p}


def print_summary_stats(df_monthly):
    """Print summary statistics to console (all months + snow-free months separately)."""
    print("\n" + "="*60)
    print("SUMMARY STATISTICS — Monthly Water Area (km²)")
    print("="*60)
    for region in df_monthly['region'].unique():
        sub_all    = df_monthly[df_monthly['region'] == region]
        sub_clean  = sub_all[~sub_all['month'].isin([12, 1, 2])]  # exclude DJF (snow months)
        sub        = sub_all['water_area_km2']
        sub_c      = sub_clean['water_area_km2']
        t_clean    = compute_trend(sub_c.values)
        print(f"\nRegion: {region}")
        print(f"  All months  — Mean: {sub.mean():.0f} km²  |  Max: {sub.max():.0f} km²  |  StdDev: {sub.std():.0f} km²")
        print(f"  Snow-free   — Mean: {sub_c.mean():.0f} km²  |  Max: {sub_c.max():.0f} km²  |  StdDev: {sub_c.std():.0f} km²")
        if t_clean:
            direction = 'decreasing' if t_clean['slope'] < 0 else 'increasing'
            sig = '(p<0.05 SIGNIFICANT)' if t_clean['p'] < 0.05 else f"(p={t_clean['p']:.3f}, not significant)"
            print(f"  Snow-free trend: {t_clean['slope']:.2f} km²/month ({direction}), R²={t_clean['r2']:.3f} {sig}")
    print(f"\n  NOTE: High values in DJF months are likely snow/ice misclassification.")
    print(f"        Use snow-free stats for hydrological interpretation.\n")


# =============================================================================
# 3. FIGURE 1 — MONTHLY TIME SERIES
# =============================================================================

def _shade_djf_months(ax, df_sub):
    """Shade Dec–Feb months on a time-axis plot to flag potential snow contamination."""
    years = df_sub['date'].dt.year.unique()
    for yr in years:
        # Dec of prior year → Feb of current year
        djf_start = pd.Timestamp(f'{yr}-12-01') - pd.DateOffset(years=1)
        djf_end   = pd.Timestamp(f'{yr}-03-01')
        ax.axvspan(djf_start, djf_end, color='#FFF9C4', alpha=0.55, zorder=0)
    # Add one legend entry for the shading
    from matplotlib.patches import Patch
    return Patch(facecolor='#FFF9C4', alpha=0.55, label='DJF — possible snow artefact')


def plot_monthly_timeseries(df_monthly, outpath):
    """Monthly water area time series with DJF snow periods flagged."""
    fig, axes = plt.subplots(3, 1, figsize=(14, 11), sharex=True)
    fig.suptitle('Aral Sea Remnant — Monthly Surface Water Area (2019–2024)',
                 fontsize=14, fontweight='bold', y=0.98)

    regions = [
        ('Full_AOI',   axes[0], COLOURS['full_aoi'],   'Full AOI (Aral Sea Basin)'),
        ('North_Aral', axes[1], COLOURS['north_aral'],  'North Aral Sea'),
        ('South_Aral', axes[2], COLOURS['south_aral'],  'Western South Aral Sea'),
    ]

    for region, ax, colour, title in regions:
        sub = df_monthly[df_monthly['region'] == region].sort_values('date').copy()
        sub = sub.dropna(subset=['water_area_km2'])

        # Shade DJF months first (background layer)
        djf_patch = _shade_djf_months(ax, sub)

        # Plot full area line (grey, light)
        ax.plot(sub['date'], sub['water_area_km2'], color=colour, linewidth=1.2,
                alpha=0.45, zorder=1)

        # Highlight snow-free months (MAM + JJA + SON) with stronger colour
        sub_clean = sub[~sub['month'].isin([12, 1, 2])].copy()
        ax.plot(sub_clean['date'], sub_clean['water_area_km2'], color=colour,
                linewidth=1.8, alpha=0.95, label='Water Area — snow-free months', zorder=2)
        ax.fill_between(sub_clean['date'], sub_clean['water_area_km2'],
                        alpha=0.15, color=colour, zorder=1)

        # Trend line — computed on snow-free months only
        x_clean = np.arange(len(sub_clean))
        t = compute_trend(sub_clean['water_area_km2'].values, x_clean)
        if t:
            # Reindex trend to full date range for visual continuity
            trend_vals_clean = t['intercept'] + t['slope'] * x_clean
            ax.plot(sub_clean['date'], trend_vals_clean, color=COLOURS['trend'],
                    linewidth=2.0, linestyle='--', alpha=0.85, zorder=3,
                    label=f"Trend (snow-free): {t['slope']:.1f} km²/mo  R²={t['r2']:.2f}  p={t['p']:.3f}")

        # Year separator lines
        for yr in range(2020, 2025):
            ax.axvline(pd.Timestamp(f'{yr}-01-01'), color='gray', linewidth=0.5,
                       linestyle=':', alpha=0.5)

        ax.set_ylabel('Water Area (km²)')
        ax.set_title(title, fontsize=11, pad=4)
        handles, labels = ax.get_legend_handles_labels()
        ax.legend(handles + [djf_patch], labels + [djf_patch.get_label()],
                  loc='upper right', fontsize=8.5)
        ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda x, _: f'{x:,.0f}'))

    axes[2].xaxis.set_major_formatter(plt.matplotlib.dates.DateFormatter('%Y-%m'))
    axes[2].xaxis.set_major_locator(plt.matplotlib.dates.MonthLocator(bymonth=[1, 4, 7, 10]))
    plt.xticks(rotation=45, ha='right')

    plt.tight_layout()
    fig.savefig(outpath)
    print(f"[SAVED] {outpath.name}")
    plt.close(fig)


# =============================================================================
# 4. FIGURE 2 — SEASONAL VARIABILITY
# =============================================================================

def plot_seasonal_variability(df_seasonal, outpath):
    """Grouped bar chart of seasonal water area per year.
    DJF bars are hatched to indicate potential snow/ice contamination."""
    df = df_seasonal[df_seasonal['season'].isin(['DJF', 'MAM', 'JJA', 'SON'])].copy()
    df['season_label'] = df['season'].map(SEASON_LABELS)

    fig, axes = plt.subplots(1, 2, figsize=(16, 7))
    fig.suptitle('Seasonal Surface Water Variability — Aral Sea (2019–2024)',
                 fontsize=14, fontweight='bold')

    years  = sorted(df['year'].unique())
    seasons_ordered = ['DJF', 'MAM', 'JJA', 'SON']
    x      = np.arange(len(years))
    width  = 0.18

    for ax_idx, (col, region_label) in enumerate([
        ('water_km2_north', 'North Aral Sea'),
        ('water_km2_south', 'Western South Aral Sea'),
    ]):
        ax = axes[ax_idx]
        for i, season in enumerate(seasons_ordered):
            sub = df[df['season'] == season].sort_values('year')
            vals = [sub[sub['year'] == yr][col].values[0]
                    if len(sub[sub['year'] == yr]) > 0 else 0 for yr in years]
            offset = (i - 1.5) * width
            # DJF: add hatch pattern to signal unreliability
            hatch = '////' if season == 'DJF' else None
            label = SEASON_LABELS[season] + (' *' if season == 'DJF' else '')
            ax.bar(x + offset, vals, width, color=COLOURS[season],
                   label=label, edgecolor='white', linewidth=0.5, hatch=hatch, alpha=0.85)

        ax.set_xlabel('Year')
        ax.set_ylabel('Water Area (km²)')
        ax.set_title(region_label, fontsize=12)
        ax.set_xticks(x)
        ax.set_xticklabels(years)
        ax.legend(loc='upper right', fontsize=9, title='Season (* = may include\nsnow artefacts)')
        ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda val, _: f'{val:,.0f}'))

    fig.text(0.5, 0.01,
             '* Winter (DJF) values may be inflated by snow/ice misclassification (MNDWI limitation in cold arid regions).',
             ha='center', fontsize=9, style='italic', color='#555555')
    plt.tight_layout(rect=[0, 0.04, 1, 1])
    fig.savefig(outpath)
    print(f"[SAVED] {outpath.name}")
    plt.close(fig)


# =============================================================================
# 5. FIGURE 3 — ANNUAL WATER AREA (MULTI-REGION)
# =============================================================================

def plot_annual_water_area(df_seasonal, outpath):
    """Line plot of annual total water area per region."""
    annual = df_seasonal[df_seasonal['season'] == 'Annual'].sort_values('year').copy()

    fig, ax = plt.subplots(figsize=(10, 5))
    fig.suptitle('Annual Surface Water Area — Aral Sea Remnant (2019–2024)',
                 fontsize=14, fontweight='bold')

    for col, label, colour in [
        ('water_km2_full',  'Full AOI',             COLOURS['full_aoi']),
        ('water_km2_north', 'North Aral Sea',        COLOURS['north_aral']),
        ('water_km2_south', 'Western South Aral Sea', COLOURS['south_aral']),
    ]:
        vals = annual[col].values
        ax.plot(annual['year'], vals, 'o-', color=colour, linewidth=2.0,
                markersize=7, label=label)
        # Value labels on each point
        for yr, v in zip(annual['year'], vals):
            ax.annotate(f'{v:.0f}', xy=(yr, v), xytext=(0, 7),
                        textcoords='offset points', ha='center', fontsize=8,
                        color=colour)

    ax.set_xlabel('Year')
    ax.set_ylabel('Water Area (km²)')
    ax.set_xticks(annual['year'].unique())
    ax.legend(loc='upper right')
    ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f'{v:,.0f}'))

    plt.tight_layout()
    fig.savefig(outpath)
    print(f"[SAVED] {outpath.name}")
    plt.close(fig)


# =============================================================================
# 6. FIGURE 4 — CHANGE DETECTION SUMMARY
# =============================================================================

def plot_change_summary(df_change, outpath):
    """Stacked bar chart summarising 2019→2024 change classes by region."""
    change_colours = {
        'Stable_Water': COLOURS['stable_w'],
        'Water_Gain':   COLOURS['gain'],
        'Water_Loss':   COLOURS['loss'],
        'Stable_Dry':   COLOURS['stable_dry'],
    }
    class_order  = ['Stable_Water', 'Water_Gain', 'Water_Loss', 'Stable_Dry']
    class_labels = {
        'Stable_Water': 'Stable Water',
        'Water_Gain':   'Water Gain',
        'Water_Loss':   'Water Loss',
        'Stable_Dry':   'Stable Dry Land',
    }

    regions = ['North_Aral', 'South_Aral', 'Full_AOI']
    fig, axes = plt.subplots(1, 2, figsize=(14, 5))
    fig.suptitle('Surface Water Change 2019→2024 — Aral Sea Remnant',
                 fontsize=14, fontweight='bold')

    # Panel 1: Stacked bar chart (excluding Stable Dry — too dominant)
    ax = axes[0]
    water_classes = ['Stable_Water', 'Water_Gain', 'Water_Loss']
    x  = np.arange(len(regions))
    w  = 0.35
    bottoms = np.zeros(len(regions))

    for cls in water_classes:
        vals = [df_change[(df_change['region'] == r) & (df_change['change_class'] == cls)]['area_km2'].sum()
                for r in regions]
        ax.bar(x, vals, w, bottom=bottoms, color=change_colours[cls],
               label=class_labels[cls], edgecolor='white')
        bottoms += np.array(vals)

    ax.set_xticks(x)
    ax.set_xticklabels(['North Aral', 'South Aral', 'Full AOI'], fontsize=10)
    ax.set_ylabel('Area (km²)')
    ax.set_title('Water Change Classes (excl. Stable Dry)', fontsize=11)
    ax.legend(loc='upper right', fontsize=9)
    ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f'{v:,.0f}'))

    # Panel 2: Net change bar chart (Gain - Loss)
    ax2 = axes[1]
    net_changes = []
    for r in regions:
        gain = df_change[(df_change['region'] == r) & (df_change['change_class'] == 'Water_Gain')]['area_km2'].sum()
        loss = df_change[(df_change['region'] == r) & (df_change['change_class'] == 'Water_Loss')]['area_km2'].sum()
        net_changes.append(gain - loss)

    bar_colours = [COLOURS['gain'] if v >= 0 else COLOURS['loss'] for v in net_changes]
    ax2.bar(x, net_changes, w, color=bar_colours, edgecolor='white')
    ax2.axhline(0, color='black', linewidth=0.8)
    ax2.set_xticks(x)
    ax2.set_xticklabels(['North Aral', 'South Aral', 'Full AOI'], fontsize=10)
    ax2.set_ylabel('Net Change (km²)')
    ax2.set_title('Net Water Area Change 2019→2024', fontsize=11)
    ax2.yaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f'{v:+,.0f}'))

    for i, v in enumerate(net_changes):
        ax2.annotate(f'{v:+.0f} km²', xy=(x[i], v),
                     xytext=(0, 8 if v >= 0 else -18),
                     textcoords='offset points', ha='center', fontsize=9)

    plt.tight_layout()
    fig.savefig(outpath)
    print(f"[SAVED] {outpath.name}")
    plt.close(fig)


# =============================================================================
# 7. FIGURE 5 — SUMMER (JJA) CLEAN SIGNAL — BEST FOR PORTFOLIO / LINKEDIN
# =============================================================================

def plot_summer_jja_trend(df_monthly, outpath):
    """
    Summer (June–August) water area per year for each sub-region.
    JJA is the most reliable season: minimum cloud cover, no snow, peak evaporation
    ensures water bodies are at their most distinct against the dry background.
    This is the cleanest signal and strongest portfolio visualisation.
    """
    # Filter JJA months only
    jja = df_monthly[df_monthly['month'].isin([6, 7, 8])].copy()

    # Aggregate to annual JJA mean per region
    jja_annual = jja.groupby(['region', 'year'])['water_area_km2'].agg(
        mean='mean', std='std', count='count'
    ).reset_index()

    fig, ax = plt.subplots(figsize=(11, 6))
    fig.patch.set_facecolor('#F8FAFB')
    ax.set_facecolor('#F8FAFB')

    plot_regions = [
        ('North_Aral', 'North Aral Sea',         COLOURS['north_aral']),
        ('South_Aral', 'Western South Aral Sea',  COLOURS['south_aral']),
    ]

    for region, label, colour in plot_regions:
        sub = jja_annual[jja_annual['region'] == region].sort_values('year')
        years_arr = sub['year'].values
        vals      = sub['mean'].values
        errs      = sub['std'].fillna(0).values

        # Shaded error band
        ax.fill_between(years_arr, vals - errs, vals + errs, alpha=0.15, color=colour)

        # Main line
        ax.plot(years_arr, vals, 'o-', color=colour, linewidth=2.5,
                markersize=9, zorder=4, label=label)

        # Value labels
        for yr, v in zip(years_arr, vals):
            ax.annotate(f'{v:,.0f}', xy=(yr, v), xytext=(0, 11),
                        textcoords='offset points', ha='center', fontsize=9,
                        fontweight='bold', color=colour)

        # Trend line
        x_num = np.arange(len(sub))
        t = compute_trend(vals, x_num)
        if t:
            trend_line = t['intercept'] + t['slope'] * x_num
            sig_marker = '**' if t['p'] < 0.05 else ''
            ax.plot(years_arr, trend_line, color=colour, linewidth=1.5,
                    linestyle='--', alpha=0.6,
                    label=f"  Trend: {t['slope']:+.0f} km²/yr  (R²={t['r2']:.2f}{sig_marker})")

    # Styling
    ax.set_xlabel('Year', fontsize=12)
    ax.set_ylabel('Mean Summer Water Area (km²)', fontsize=12)
    ax.set_title('Summer (JJA) Surface Water Area — Aral Sea Remnant (2019–2024)',
                 fontsize=14, fontweight='bold', pad=12)
    ax.set_xticks(sorted(jja_annual['year'].unique()))

    # Reference lines
    for yr in sorted(jja_annual['year'].unique()):
        ax.axvline(yr, color='#CCCCCC', linewidth=0.7, linestyle=':', zorder=0)

    ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda v, _: f'{v:,.0f}'))
    ax.legend(loc='upper right', fontsize=10, frameon=True,
              facecolor='white', edgecolor='#DDDDDD')

    # Caption
    fig.text(0.5, -0.02,
             'June–August median composites from Sentinel-2 SR (MNDWI > 0.0 threshold) | '
             'Error bands show ±1 std dev across monthly composites within the JJA window.',
             ha='center', fontsize=8.5, color='#666666', style='italic')

    plt.tight_layout()
    fig.savefig(outpath, bbox_inches='tight')
    print(f"[SAVED] {outpath.name}")
    plt.close(fig)


# =============================================================================
# 8. MAIN
# =============================================================================

def main():
    print("\n" + "="*60)
    print("  Aral Sea NDWI Post-Processing & Visualisation")
    print("  Project: 02_Surface_Water_NDWI_TimeSeries")
    print("="*60)

    # --- Load data ---
    monthly_path  = DATA_DIR / 'water_area_monthly_2019_2024.csv'
    seasonal_path = DATA_DIR / 'water_area_seasonal_2019_2024.csv'
    change_path   = DATA_DIR / 'change_stats_2019_2024.csv'

    df_monthly  = load_monthly_data(monthly_path)
    df_seasonal = load_seasonal_data(seasonal_path)
    df_change   = load_change_data(change_path)

    print(f"\nMonthly records loaded : {len(df_monthly)}")
    print(f"Seasonal records loaded: {len(df_seasonal)}")
    print(f"Change records loaded  : {len(df_change)}")

    # --- Summary statistics ---
    print_summary_stats(df_monthly)

    # --- Generate figures ---
    print("\nGenerating figures...")
    plot_monthly_timeseries(df_monthly,    FIGURES_DIR / 'ndwi_timeseries_monthly.png')
    plot_seasonal_variability(df_seasonal, FIGURES_DIR / 'seasonal_variability.png')
    plot_annual_water_area(df_seasonal,    FIGURES_DIR / 'annual_water_area.png')
    plot_change_summary(df_change,         FIGURES_DIR / 'change_detection_summary.png')
    plot_summer_jja_trend(df_monthly,      FIGURES_DIR / 'summer_water_trend_jja.png')

    print(f"\nAll figures saved to: {FIGURES_DIR}")
    print("\nFigures generated:")
    for f in sorted(FIGURES_DIR.glob('*.png')):
        print(f"  {f.name}")
    print("\nDone.")


if __name__ == '__main__':
    main()
