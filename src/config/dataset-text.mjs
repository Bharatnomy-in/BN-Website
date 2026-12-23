// The words on each dataset's own page (/datasets/<slug>).
//   what     what the dataset is
//   how      how the figures are computed, one point per line
//   notes    what to keep in mind when using it
//   source   who the figures come from, and where to find the original
// The table of columns still comes from the dataset's README.
// Text can use **bold** and `code`.
const IMD = 'https://imdpune.gov.in/lrfindex.php';
const THANE = "Districts follow the 2011 boundaries, so Thane includes today's Palghar.";

export const DATASET_TEXT = {
  'temperature': {
    what: "How hot each district gets, year by year: average and extreme temperatures, hot days, heat wave days and warm nights. One row per district per year.",
    how: [
      "**District temperature** is the area-weighted average of the 1-degree IMD grid cells that overlap the district (2 to 7 cells per district).",
      "**Normal** is the 1991 to 2020 average for that time of year, smoothed over 31 days.",
      "**Heat wave day** (IMD's rule for the plains): the day's maximum is at least 40 °C and at least 4.5 °C above normal, or at least 45 °C. **Severe** means at least 6.5 °C above normal, or at least 47 °C.",
      "**Warm night** (IMD): the minimum is at least 4.5 °C above normal on a day when the maximum reaches 40 °C.",
      "**Unusually hot day**: hotter than 90% of the same calendar days in 1991 to 2020.",
    ],
    notes: [
      "A grid cell is about 110 km across, so it smooths out the hottest afternoons. Heat wave and warm night counts are much lower than at weather stations, and are best read as a trend.",
      "From 2008, IMD's grid is based on fewer stations (about 180).",
      THANE,
    ],
    source: { name: 'India Meteorological Department (IMD), Pune. Daily maximum and minimum temperature on a 1-degree grid (Srivastava et al. 2009)', links: [IMD] },
  },
  'rainfall': {
    what: "How much it rains in each district, year by year and season by season: the departure from normal, rainy and heavy-rain days, dry spells and a drought index. One row per district per year.",
    how: [
      "**District rainfall** is the area-weighted average of the 0.25-degree IMD grid cells that overlap the district, worked out for every day (3 cells for Mumbai City, 45 for Ahilyanagar).",
      "**Normal** is the 1971 to 2020 average, IMD's long period average. **Departure** is how far a year is above or below it, in %.",
      "**Seasons**: pre-monsoon is March to May, the south-west monsoon June to September, and the post-monsoon October to December.",
      "**Rainy day**: 2.5 mm or more. **Heavy, very heavy and extremely heavy** rain days: 64.5, 115.6 and 204.5 mm or more (IMD).",
      "**Monsoon dry spell** (our definition): 7 or more days in a row with less than 2.5 mm, June to September.",
      "**Drought index (SPI)**: the year's rain compared with 1971 to 2020 as a standard score. Below −1 is moderately dry, below −1.5 severely dry, below −2 extremely dry.",
    ],
    notes: [
      "Heavy-rain days are counted on the district average, so a downpour over part of a district counts for less than at a single rain gauge.",
      "IMD's grid gives Pune an exceptional 2005: 4,342 mm, against an average of 1,011 mm. We keep it as IMD published it.",
      "Mumbai City and Mumbai Suburban rest on very few grid cells, so their figures describe the surrounding area as much as the district.",
      THANE,
    ],
    source: { name: 'India Meteorological Department (IMD), Pune. Daily rainfall on a 0.25-degree grid (Pai et al. 2014)', links: [IMD] },
  },
  'air-quality': {
    what: "How many days a year each district's monitored cities spent in each air quality (AQI) category, with the share of days above AQI 100 and the average and highest AQI. One row per district per year.",
    how: [
      "We count **city-days**: one city in the CPCB bulletin on one day. A district's cities are added together, so Thane, with up to eight cities, can have up to eight city-days per date.",
      "**Share above 100** is the city-days with an AQI above 100, divided by all the city-days reported.",
      "**Average AQI** is the mean over all of the district's city-days.",
    ],
    notes: [
      "Only districts with a monitored city appear: 9 districts from 2015, about 25 from 2023. A missing district means no monitor, not clean air.",
      "2015 starts on 1 May and 2026 ends on 27 October, so both are part-years.",
      "The bulletin gives one figure for Mumbai, so Mumbai City and Mumbai Suburban are identical.",
      "Navi Mumbai and Belapur are counted in Thane; Virar and Boisar in Palghar.",
    ],
    source: { name: 'Central Pollution Control Board (CPCB), National Air Quality Index daily bulletins (4 pm)', links: ['https://cpcb.nic.in/AQI_Bulletin.php'] },
  },
  'power-stations': {
    what: "Every grid-connected coal, gas, oil, hydro and nuclear power station in Maharashtra that the Central Electricity Authority lists: where it stands, how much it generated each year and how much CO2 it emitted. 55 stations over 9 years, one row per station per year.",
    how: [
      "Generation, CO2 and capacity are copied unchanged from the CEA table.",
      "We add the district each station stands in. Add up a district's stations for its total.",
    ],
    notes: [
      "Capacity is the 31 March 2026 figure for every year, so a station that has retired units shows today's capacity.",
      "A blank generation cell is a dash in CEA's table, mostly small hydro stations and years a station did not run.",
      "Solar, wind and other non-hydro renewables, and factories' own (captive) plants, are not in this list.",
      "Koyna is placed in Ratnagiri, where its powerhouses are; its dam is in Satara.",
    ],
    source: { name: 'Central Electricity Authority (CEA), CO2 Baseline Database for the Indian Power Sector, Version 22.0', links: ['https://cea.nic.in/cdm-co2-baseline-view?mappingId=234&lang=en'] },
  },
  'forest-cover': {
    what: "How much of each district is under forest, split by how dense the tree canopy is. One row per district, for 2023.",
    how: [
      "The figures are the Forest Survey of India's own, taken from its 2023 report without any recalculation.",
      "**Forest cover** is land of 1 hectare or more where tree canopy covers at least 10% of the ground.",
    ],
    notes: [
      "This is a single report, not a series, so it cannot show change over time.",
      "The report's state total is left out; add up the districts instead.",
    ],
    source: { name: 'Forest Survey of India (FSI), India State of Forest Report 2023, Volume II', links: ['https://fsi.nic.in/forest-report-2023'] },
  },
  'cyclones': {
    what: "How many depressions and cyclones passed over each district every year, how many were at cyclone strength, and the strongest wind. One row per district per year.",
    how: [
      "We join each storm's recorded positions (every 3 or 6 hours) with straight lines. A storm **crosses** a district if its line touches the district.",
      "**Strength** is the higher wind speed of the two positions at the ends of a line; a district gets the strongest line that touches it.",
      "**Grades** are IMD's: a cyclonic storm has winds of 34 knots or more, a severe one 48, a very severe one 64 (1 knot = 1.852 km/h).",
    ],
    notes: [
      "This is our calculation, not an IMD table. It follows the storm's centre only: a district hit by its rain or wind, but not its centre, gets 0.",
      "Strength can be overstated for a storm that has just come ashore, so read those columns as \"up to\".",
      "It covers systems IMD tracked from the Bay of Bengal and the Arabian Sea, and those formed over land. Local thunderstorms are not included.",
      THANE,
    ],
    source: { name: 'India Meteorological Department (IMD), RSMC New Delhi, best tracks of cyclonic disturbances over the North Indian Ocean', links: ['https://rsmcnewdelhi.imd.gov.in/report.php?internal_menu=MzM='] },
  },
  'rainfall-variability': {
    what: "How much each district's yearly rainfall swings from one year to the next. One row per district, covering 1971 to 2020.",
    how: [
      "We take each district's yearly rainfall for the 50 years from 1971 to 2020 and work out its average and standard deviation.",
      "**Variability** (the coefficient of variation) is the standard deviation divided by the average, in %. The higher it is, the less reliable the rain.",
    ],
    notes: [
      "Pune's variability (57%, against 18 to 34% elsewhere) comes from a single year: IMD's grid gives Pune 4,342 mm in 2005.",
      THANE,
    ],
    source: { name: 'India Meteorological Department (IMD), Pune. Daily rainfall on a 0.25-degree grid (Pai et al. 2014)', links: [IMD] },
  },
  'wind-resource': {
    what: "How much wind energy is available 100 m above the ground, the height of a turbine's hub: average wind power density and wind speed in each district, and in its windiest parts. One row per district.",
    how: [
      "**District average** is the mean of all the 250 m grid cells inside the district. The **90th percentile** shows its windiest spots, which is where wind farms are built.",
      "**Wind power density** (W/m²) is the energy the wind carries through each square metre. The Global Wind Atlas computes it from the full spread of wind speeds, so it cannot be worked out from the average speed alone.",
    ],
    notes: [
      "These are modelled long-term averages (2008 to 2017), not measurements, and not an assessment of any site.",
      THANE,
    ],
    source: { name: 'Global Wind Atlas 3 (Technical University of Denmark, with the World Bank / ESMAP)', links: ['https://globalwindatlas.info/'] },
  },
  'active-fires': {
    what: "How many vegetation fires NASA's MODIS satellites detected in each district, in total and by season. It is often used to follow crop-residue and forest burning. One row per district per year.",
    how: [
      "Each detection is placed in the district it falls in and counted by its date.",
      "Only presumed vegetation fires are counted. Fixed heat sources, such as steel plants, and offshore detections are left out.",
    ],
    notes: [
      "These are detections, not fires or area burnt. A large fire can be detected several times; small or short fires, and fires under cloud, are missed. Use the counts to compare places and years.",
      "The data does not say whether a fire was on farmland or in a forest.",
      "A district with no detection in a year has 0.",
      THANE,
    ],
    source: { name: 'NASA Fire Information for Resource Management System (FIRMS), MODIS Collection 6.1 active fire detections', links: ['https://firms.modaps.eosdis.nasa.gov/country/'] },
  },
  'power-plants': {
    what: "Every power plant in Maharashtra in the World Resources Institute's Global Power Plant Database, of every fuel: its capacity, location, owner and the year it was commissioned. One row per plant.",
    how: [
      "Capacity, coordinates, owner and year are as WRI published them in its 2021 release.",
      "We add the district each plant stands in, by placing its coordinates on the 2011 district map.",
    ],
    notes: [
      "The database stops at 2021, so plants commissioned after about 2020, including much of the newer solar and wind, are missing.",
      "This is not an official government list. WRI compiled it from CEA, company and other sources.",
      "Blank cells are blank in the original.",
      "Plants in today's Palghar, such as Dahanu, are listed under Thane.",
    ],
    source: { name: 'World Resources Institute (WRI), Global Power Plant Database v1.3.0', links: ['https://datasets.wri.org/dataset/globalpowerplantdatabase'] },
  },
  'solar-resource': {
    what: "How much sunlight reaches the ground in each district and how much electricity a solar panel would make from it, with the best panel tilt and the air temperature. One row per district.",
    how: [
      "Each district's figure is the plain average of the Global Solar Atlas grid cells inside it (about 250 m wide for sunlight, about 1 km for solar output and temperature).",
      "**Solar output** assumes a standard system: crystalline-silicon panels, fixed at the best tilt, with typical losses.",
    ],
    notes: [
      "These are modelled long-term averages from satellite data (1999 to 2018), not measurements.",
      "They cover the whole district, including land not suited to solar plants, so the best sites do better than the average.",
      THANE,
    ],
    source: { name: 'Global Solar Atlas 2.0 (Solargis, for the World Bank / ESMAP)', links: ['https://globalsolaratlas.info/download/india'] },
  },
  'solar-pv-monthly': {
    what: "How much electricity a standard solar system would make per day in each month of the year, in every district. It shows where, and by how much, the monsoon cuts solar output. One row per district per month.",
    how: [
      "Each figure is the plain average of the Global Solar Atlas grid cells (about 1 km wide) inside the district.",
      "**Solar output** assumes a standard system: crystalline-silicon panels, fixed at the best tilt, with typical losses.",
    ],
    notes: [
      "Each month is an average over 1999 to 2018, not a month in a particular year.",
      "These are modelled figures from satellite data, not measurements.",
      THANE,
    ],
    source: { name: 'Global Solar Atlas 2.0 (Solargis, for the World Bank / ESMAP)', links: ['https://globalsolaratlas.info/download/india'] },
  },
  'odf-plus-villages': {
    what: "How many villages in each district the Swachh Bharat Mission counts as ODF Plus: villages that stay free of open defecation and also manage their waste. One row per district for each of two dates, 1 April 2022 and 24 November 2026.",
    how: [
      "The figures are the mission's own, taken from its dashboard without any recalculation.",
      "Villages are graded **Aspiring** (they manage solid or liquid waste), **Rising** (they manage both) or **Model** (both, and the village is also visibly clean and runs awareness work).",
    ],
    notes: [
      "Rural only: Mumbai City and Mumbai Suburban have no villages, so they are not included.",
      "The two dates are snapshots; nothing is available for the time in between.",
    ],
    source: { name: 'Department of Drinking Water and Sanitation, Ministry of Jal Shakti: Swachh Bharat Mission (Grameen) dashboard', links: ['https://sbm.gov.in/sbmgdashboard/statesdashboard.aspx'] },
  },
  'rural-tap-water': {
    what: "How many rural households there are in each district, and how many have a working tap connection at home under the Jal Jeevan Mission. One row per district, as of 28 October 2026.",
    how: [
      "The figures are the mission's own, taken from its dashboard without any recalculation.",
    ],
    notes: [
      "Rural households only: the mission does not cover city water supply, so Mumbai City and Mumbai Suburban are not included.",
      "The dashboard is updated all the time, so it will show different figures today.",
    ],
    source: { name: 'Department of Drinking Water and Sanitation, Ministry of Jal Shakti: Jal Jeevan Mission dashboard', links: ['https://ejalshakti.gov.in/jjmreport/JJMIndia.aspx'] },
  },
  'household-energy': {
    what: "How households in each district lit their homes and what they cooked with in 2011, along with the rest of the Census table on housing and amenities. One row per district for all, rural and urban households.",
    how: [
      "The figures are the Census of India's own percentages, taken from table HH-14 without any recalculation.",
      "Each figure is a share of households. The options within a group, such as cooking fuels, add up to 100 apart from rounding.",
    ],
    notes: [
      "This is the 2011 Census, so it describes homes as they were then.",
      "Mumbai City and Mumbai Suburban are fully urban, so they have no rural row.",
      THANE,
    ],
    source: { name: 'Office of the Registrar General & Census Commissioner, Census of India 2011, table HH-14', links: ['https://censusindia.gov.in/nada/index.php/catalog'] },
  },
  'electricity-supply': {
    what: "Maharashtra's electricity system month by month: the highest demand and how much of it was met, and the energy needed over the month and how much was supplied. One row per month, for the whole state.",
    how: [
      "The figures are as the Central Electricity Authority printed them. We join its two monthly reports, one on peak demand and one on energy, by month.",
      "**Peak demand** is the highest demand of the month, in MW. **Energy** is the total over the month, in million units (1 MU = 1 GWh).",
    ],
    notes: [
      "A blank cell means that month is missing from the CEA report. We do not fill anything in.",
    ],
    source: { name: 'Central Electricity Authority (CEA), Ministry of Power, Power Supply Position reports', links: [
      'https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10011&title=Power%20Supply%20Position%20-%20Peak&lang=en',
      'https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10010&title=Power%20Supply%20Position%20-%20Energy&lang=en'], linkNames: ['Peak demand report', 'Energy report'] },
  },
};

// Clearer meanings for columns the READMEs describe in groups. Anything not listed
// here is shown as the README has it.
export const COLUMN_TEXT = {
  // in every dataset
  'state_ut': 'State',
  'lgd_state_code': 'State code in the Local Government Directory (LGD)',
  'district': 'District name',
  'lgd_district_code': 'District code in the Local Government Directory (LGD). It is the same in every dataset, so use it to join them',
  'district_census_code': 'District code in the 2011 Census',
  'district_census_name': 'District name in the 2011 Census',
  'raster_coverage_pct': 'Share of the district that the source grid covers, %',
  // temperature
  'tmax_mean_c': "Average of the year's daily maximum temperatures, °C",
  'tmin_mean_c': "Average of the year's daily minimum temperatures, °C",
  'tmax_highest_c': 'Highest daily maximum of the year, °C',
  'tmin_highest_c': 'Highest daily minimum of the year (the warmest night), °C',
  'tmin_lowest_c': 'Lowest daily minimum of the year (the coldest night), °C',
  'tmax_mean_mar_may_c': 'Average daily maximum, March to May, °C',
  'tmin_mean_mar_may_c': 'Average daily minimum, March to May, °C',
  'days_tmax_40c_or_more': 'Days when the maximum reached 40 °C or more',
  'days_tmax_45c_or_more': 'Days when the maximum reached 45 °C or more',
  'heatwave_days': "Days that meet IMD's heat wave rule",
  'severe_heatwave_days': "Days that meet IMD's severe heat wave rule",
  'warm_nights': "Nights that meet IMD's warm night rule",
  'days_tmax_above_p90': 'Unusually hot days: maximum above the 90th percentile for that time of year, 1991 to 2020',
  'nights_tmin_above_p90': 'Unusually warm nights: minimum above the 90th percentile for that time of year, 1991 to 2020',
  // rainfall
  'rainfall_mar_may_mm': 'Pre-monsoon rainfall, March to May, mm',
  'rainfall_jun_sep_mm': 'South-west monsoon rainfall, June to September, mm',
  'rainfall_oct_dec_mm': 'Post-monsoon rainfall, October to December, mm',
  'heavy_rain_days_64_5mm': 'Days with 64.5 mm or more',
  'very_heavy_rain_days_115_6mm': 'Days with 115.6 mm or more',
  'extremely_heavy_rain_days_204_5mm': 'Days with 204.5 mm or more',
  'rx1day_mm': 'Rain on the wettest day of the year, mm',
  'rx5day_mm': 'Rain over the wettest 5 days in a row, mm',
  'rainfall_annual_departure_pct': 'Annual rainfall compared with the 1971 to 2020 average, %',
  'rainfall_mar_may_departure_pct': 'Pre-monsoon rainfall compared with the 1971 to 2020 average, %',
  'rainfall_jun_sep_departure_pct': 'Monsoon rainfall compared with the 1971 to 2020 average, %',
  'rainfall_oct_dec_departure_pct': 'Post-monsoon rainfall compared with the 1971 to 2020 average, %',
  'spi_annual': 'Drought index (SPI) for the whole year',
  'spi_jun_sep': 'Drought index (SPI) for the monsoon, June to September',
  // rainfall variability
  'rainfall_annual_mean_mm': 'Average yearly rainfall, mm',
  'rainfall_annual_sd_mm': 'Standard deviation of yearly rainfall, mm',
  'rainfall_annual_cv_pct': 'Variability of yearly rainfall (coefficient of variation), %',
  'rainfall_jun_sep_mean_mm': 'Average monsoon rainfall, June to September, mm',
  'rainfall_jun_sep_sd_mm': 'Standard deviation of monsoon rainfall, mm',
  'rainfall_jun_sep_cv_pct': 'Variability of monsoon rainfall (coefficient of variation), %',
  // air quality
  'cities': 'Monitored cities counted, separated by semicolons',
  'city_days_reported': 'City-days reported in the year',
  'city_days_good': 'City-days rated Good (AQI 0 to 50)',
  'city_days_satisfactory': 'City-days rated Satisfactory (51 to 100)',
  'city_days_moderate': 'City-days rated Moderate (101 to 200)',
  'city_days_poor': 'City-days rated Poor (201 to 300)',
  'city_days_very_poor': 'City-days rated Very Poor (301 to 400)',
  'city_days_severe': 'City-days rated Severe (401 to 500)',
  'aqi_mean': "Average AQI over the year's city-days",
  'aqi_highest': 'Highest AQI on any city-day of the year',
  // power stations and plants
  'sector': 'Who owns it: CENTER (central government), STATE or PVT (private)',
  'fuel_1': 'Main fuel (COAL, GAS, OIL); blank for hydro and nuclear',
  'fuel_2': 'Secondary fuel, if any; blank for hydro and nuclear',
  'latitude': 'Latitude, decimal degrees (WGS84)',
  'longitude': 'Longitude, decimal degrees (WGS84)',
  'other_fuel1': 'Second fuel, if any',
  'other_fuel2': 'Third fuel, if any',
  'other_fuel3': 'Fourth fuel, if any',
  'source': 'Who reported the plant',
  'url': 'Link to that source',
  // forests and fires
  'source_marks': "Marks printed in the report: H is a hill district; an asterisk mark is not explained there",
  'fire_detections_jan_feb': 'Detections in January and February',
  'fire_detections_mar_may': 'Detections from March to May',
  'fire_detections_jun_sep': 'Detections from June to September',
  'fire_detections_oct_dec': 'Detections from October to December',
  // cyclones
  'cyclonic_storms_crossing_34kt': 'Of these, how many were at cyclonic-storm strength (34 knots or more) over the district',
  'severe_cyclonic_storms_crossing_48kt': 'How many were at severe strength (48 knots or more)',
  'very_severe_cyclonic_storms_crossing_64kt': 'How many were at very severe strength (64 knots or more)',
  'max_wind_over_district_kt': 'Strongest wind of any storm crossing the district, knots. Blank if none crossed or the wind was not recorded',
  // wind
  'power_density_100m_mean_w_m2': 'Average wind power density at 100 m, W/m²',
  'power_density_100m_p90_w_m2': "Wind power density at 100 m in the district's windiest parts (90th percentile), W/m²",
  'wind_speed_100m_mean_ms': 'Average wind speed at 100 m, metres per second',
  'wind_speed_100m_p90_ms': "Wind speed at 100 m in the district's windiest parts (90th percentile), metres per second",
  // ODF Plus
  'odf_plus_aspiring_villages': 'Villages graded Aspiring',
  'odf_plus_rising_villages': 'Villages graded Rising',
  'odf_plus_model_villages': 'Villages graded Model',
  'odf_plus_villages_pct': 'Share of villages that are ODF Plus, %, as published',
  'odf_plus_model_villages_pct': 'Share of villages graded Model, %, as published',
};

/** A README's words without links or pointers to files in the data repo. */
export const plainText = (t) => String(t ?? '')
  .replace(/,?\s*as cleaned in \[`[^`]+`\]\([^)]*\)/g, '')
  .replace(/,?\s*\(?from (?:the 2011 district boundary and )?\[?`_reference\/[^`]+`(?:\]\([^)]*\))?(?: \(added by Bharatnomy\))?\)?/g, '')
  .replace(/\s*\(e\.g\. `[^)]*\)/g, '')
  .replace(/\s*\(see the generation table\)/g, '')
  .replace(/\[([^\]]+)\]\([^)]*github\.com[^)]*\)/g, '$1')
  .replace(/\s+([.,)])/g, '$1').trim();
