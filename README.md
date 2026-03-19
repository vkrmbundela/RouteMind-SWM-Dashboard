# RouteMind Website Module

This folder contains the local Flask API and static web assets used to visualize RouteMind simulation output.

## What It Does

- Serves the website UI from the static folder.
- Exposes API endpoints for route simulation and static map points.
- Uses the local core engine/data modules from the project root.

## Local Run

From this folder:

1. python app.py
2. Open http://127.0.0.1:5000/

## API Smoke Test (No Browser)

From this folder:

1. python -c "import app as a; c=a.app.test_client(); r=c.post('/api/simulate', json={}); print(r.status_code, sorted(r.get_json()['metrics'].keys()))"

Expected:
- Status code: 200
- Metrics keys: total_dist, total_waste, total_co2, total_routes

## Notes

- The canonical optimization pipeline and solver live under manual_run.
- This website module is intended for local demonstration and visualization of generated routes.
