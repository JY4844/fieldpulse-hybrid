import { type SectorId } from "./offlineStore";

export interface IncidentPreset {
  id: string;
  label: string;
  sector: SectorId;
  title: string;
  notes: string;
}

export const SECTORS: Record<
  SectorId,
  { name: string; subtitle: string; x: number; y: number }
> = {
  A: { name: "Sector A", subtitle: "HV Substation", x: 115, y: 85 },
  B: { name: "Sector B", subtitle: "Cooling Loop", x: 325, y: 85 },
  C: { name: "Sector C", subtitle: "Access Tunnel", x: 115, y: 215 },
  D: { name: "Sector D", subtitle: "Rooftop Array", x: 325, y: 215 },
};

export const INCIDENT_PRESETS: IncidentPreset[] = [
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
];
