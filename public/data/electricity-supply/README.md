# Electricity demand and supply by month, Maharashtra, January 2013 to August 2026

Maharashtra's electricity system every month: the highest demand of the month (peak, MW) and how much of it was met, and the total energy needed over the month (million units, MU) and how much was supplied. Joined by Bharatnomy from two Central Electricity Authority (CEA) power supply position reports; values are as CEA printed them.

## Source

- **Data:** Central Electricity Authority (CEA), Ministry of Power, *Peak Power Supply Position Report (Revised)*, monthly; Central Electricity Authority (CEA), Ministry of Power, *Energy Power Supply Position Report (Revised)*, monthly
- **Link:** https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10011&title=Power%20Supply%20Position%20-%20Peak&lang=en (one PDF per month) ; https://cea.nic.in/reports/dashboardView?headingId=107&subHeadingId=1003&subSubHeadingId=10010&title=Power%20Supply%20Position%20-%20Energy&lang=en (one PDF per month)
- **Downloaded:** 12 Nov 2026 (162 PDFs; not committed, `pipelines/cea/fetch_psp_peak.sh` downloads them, see [`_sources/cea-power-supply-position/`](../_sources/cea-power-supply-position/)); 17 Nov 2026 (original in 164 files listed (about 56 MB, not committed; `pipelines/cea/fetch_psp_energy.sh` downloads them, see [`_sources/cea-power-supply-position/`](../_sources/cea-power-supply-position/)))
- **Period:** 2013-01 to 2026-08
- **Warehouse tables:** `ENG_peak-demand_2013-01-to-2026-08_STATES_CEA`, `ENG_energy-supply-position_2013-01-to-2026-08_STATES_CEA` (BN-DATA @ ff7d662), filtered to Maharashtra and joined on month by Bharatnomy

## Columns

| Column | Meaning |
|---|---|
| `state_ut`, `lgd_state_code` | Maharashtra, 27 |
| `year` | Calendar year |
| `month` | Month, YYYY-MM |
| `financial_year` | Financial year (April to March) |
| `peak_demand_mw` | Highest demand in the month, MW |
| `peak_met_mw` | Peak demand that was met, MW |
| `peak_shortage_mw` | Peak demand not met, MW (0 = none) |
| `energy_requirement_mu` | Energy needed in the month, million units (MU = GWh) |
| `energy_supplied_mu` | Energy supplied, MU |
| `energy_shortage_mu` | Energy not supplied, MU |
| `energy_shortage_pct` | Energy not supplied, % of requirement |

## Notes

- A blank cell means the month is missing from that CEA report series; nothing is filled in.
- 1 MU (million units) = 1 GWh = 10 lakh kWh.
