import { type MissionScale, type SectorId } from "./offlineStore";

export interface IncidentPreset {
  id: string;
  label: string;
  sector: SectorId;
  title: string;
  notes: string;
}

export const SECTORS_BY_SCALE: Record<
  MissionScale,
  Record<SectorId, { name: string; subtitle: string; x: number; y: number }>
> = {
  national: {
    A: { name: "Sector A", subtitle: "HV Substation", x: 115, y: 85 },
    B: { name: "Sector B", subtitle: "Cooling Loop", x: 325, y: 85 },
    C: { name: "Sector C", subtitle: "Access Tunnel", x: 115, y: 215 },
    D: { name: "Sector D", subtitle: "Rooftop Array", x: 325, y: 215 },
  },
  personal: {
    A: { name: "Zone A", subtitle: "Home & Shelter", x: 115, y: 85 },
    B: { name: "Zone B", subtitle: "Power, Gas & Water", x: 325, y: 85 },
    C: { name: "Zone C", subtitle: "Family & Medical", x: 115, y: 215 },
    D: { name: "Zone D", subtitle: "Evac Route & Car", x: 325, y: 215 },
  },
};

export const PRESETS_BY_SCALE: Record<MissionScale, IncidentPreset[]> = {
  national: [
    {
      id: "substation-thermal",
      label: "Substation 94°C IR Spike",
      sector: "A",
      title: "Main Transformer T-2 Thermal Spike & 120Hz Hum",
      notes:
        "IR camera reads 94.2C on HV transformer T-2 bushing (baseline 62C). Audible 120Hz vibration increasing near oil conservatory. No visible arc yet, but cellular bars dropped to zero inside concrete vault.",
    },
    {
      id: "cooling-pressure",
      label: "Cooling Loop -18 PSI Drop",
      sector: "B",
      title: "Secondary Glycol Loop Pressure Drop (-18 PSI)",
      notes:
        "Primary manifold feeding Substation T-2 heat exchanger dropped from 46 PSI to 28 PSI over 14 minutes. Slow glycol weep spotted on flange B-04; pump #2 cavitation noise audible.",
    },
    {
      id: "tunnel-lighting",
      label: "Tunnel B Relay Flicker",
      sector: "C",
      title: "Access Tunnel Emergency Lighting & Relay Chatter",
      notes:
        "Emergency LED bank 3 flickering intermittently along lower cable tray C-12. Ambient humidity 88%, slight ozone odor near conduit junction box. Radio repeater offline in tunnel.",
    },
    {
      id: "solar-ground-fault",
      label: "Rooftop Inverter Ground Fault",
      sector: "D",
      title: "String Inverter #4 Isolation Resistance Fault",
      notes:
        "Inverter #4 tripped with Error 3402 (DC isolation resistance < 180 kOhm) after wind gusts. DC disconnect intact; roof hatch latch loose.",
    },
    {
      id: "hazmat-vent",
      label: "Hazmat Locker Vent Drift",
      sector: "B",
      title: "Battery Room Exhaust Fan RPM & VOC Sensor Drift",
      notes:
        "Exhaust fan #1 running at 65% rated RPM; handheld meter shows 18 ppm solvent vapor near sealed storage cabinet. No active spill observed.",
    },
  ],
  personal: [
    {
      id: "home-quake-leak",
      label: "Basement Pipe & Breaker",
      sector: "A",
      title: "Post-Quake Basement Water Leak Near Main Panel",
      notes:
        "After 5.8 tremor, cellular network is down (0 bars). Standing water spreading 2 meters from main electrical breaker panel in basement; warm humming noise from panel box.",
    },
    {
      id: "home-gas-meter",
      label: "Gas Meter Hiss & Odor",
      sector: "B",
      title: "Faint Gas Odor & Pressure Drop at Exterior Meter",
      notes:
        "Detected faint sulfur odor near exterior gas valve and water heater flue after shaking. Pilot light went out; main shutoff wrench is in garage.",
    },
    {
      id: "family-med-insulin",
      label: "Power Outage + Insulin",
      sector: "C",
      title: "Blackout Impacting Refrigerated Medication (Insulin)",
      notes:
        "Home grid power out for 4 hours; fridge temperature rising to 11C. Need offline cooling checklist for family insulin supply and backup portable battery plan.",
    },
    {
      id: "evac-road-blocked",
      label: "Bridge Road Debris",
      sector: "D",
      title: "Fallen Tree Blocking Primary Neighborhood Exit",
      notes:
        "Primary downhill road blocked by fallen tree and downed telecom line; secondary hill route appears clear for compact car evacuation.",
    },
  ],
};

export const SECTORS = SECTORS_BY_SCALE.national;
export const INCIDENT_PRESETS = PRESETS_BY_SCALE.national;
