# RouteMind: Urban Solid Waste Management Optimization

![Project Hero Image](https://raw.githubusercontent.com/user/repo/main/images/hero.png) <!-- Update later -->

RouteMind is an advanced analytical framework and web-based visualization dashboard designed to optimize solid waste management operations in urban environments, specifically tested in Hyderabad, India.

This project was developed for the **ElanNVision Competition**.

## The Challenge

Urban waste collection routing is a complex manifestation of the Site-Dependent Capacitated Vehicle Routing Problem (SD-CVRP), exacerbated by high-density urban geography, traffic congestion patterns, and vehicle accessibility constraints. Specifically:

- **Narrow Road Topology:** High-volume 16-ton compactor trucks cannot navigate dense residential "First-Mile" zones.
- **Traffic Congestion:** Collection times directly impact fuel consumption and CO2 emissions.
- **Micro-Level Planning:** Traditional macroscopic zoning fails at the street-level resolution.

## Our Solution Framework

RouteMind addresses these challenges through a 5-stage analytical pipeline:

1. **Intelligent Zoning (K-Means Clustering):** Macroscopic division of the city into spatial clusters.
2. **Road Network Analysis:** Microscopic analysis using OpenStreetMap (OSM) to assess street width capacities.
3. **The "Green Cascade" Heuristic:** A custom algorithm prioritizing Zero-Emission Vehicles (EVs) for First-Mile collection and larger ICE trucks for arterial aggregation.
4. **Hybrid GA-SA Metaheuristic:** A solver combining a Genetic Algorithm (global exploration) with Simulated Annealing (local refinement) to minimize routing costs, distance, and CO2 emissions.
5. **Interactive Visualization:** A dynamic dashboard to visually validate generated routes and telemetry.

## Features

- 🗺️ **Interactive Leaflet Dashboard:** Visualize optimized routes for each topological zone with real-time HUDs.
- 📊 **Dynamic Analytics:** View estimated fuel consumption, carbon footprint (CO2 reduction), and fleet utilization statistics.
- 🚚 **Topological Fleet Matching:** Accurately routes 4T, 8T, and 16T vehicles based on road accessibility.
- ⏳ **Time-Window Awareness:** Simulates traffic density variations (e.g., peak morning traffic penalties) to optimize scheduling.

## Technical Architecture

- **Frontend Visualization:** HTML5, CSS3, JavaScript (Vanilla), Leaflet.js, Chart.js.
- **Core Algorithm:** Python (Pandas, Numpy, NetworkX, OSMnx).
- **API Backend:** Flask.

## Getting Started (Local Simulation)

If you wish to run the interactive dashboard locally:

1. Clone the repository.
2. Ensure you have Python installed.
3. Run `python app.py` inside the `Website/` directory.
4. Open your browser and navigate to `http://127.0.0.1:5000/`.

> **Note on Algorithm Code:** The core hybrid GA-SA optimization algorithm logic has been hidden from this public repository for IP and academic integrity reasons. The provided code runs the pre-calculated, optimized routes.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
