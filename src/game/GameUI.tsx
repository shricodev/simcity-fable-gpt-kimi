"use client";

import {
  Building2,
  AlertTriangle,
  Camera,
  CircleDollarSign,
  CheckCircle2,
  CloudRain,
  Clock3,
  Factory,
  Flame,
  Gauge,
  Hammer,
  Heart,
  Home,
  Landmark,
  Map,
  Moon,
  MousePointer2,
  Pause,
  Pickaxe,
  Play,
  RotateCcw,
  Radio,
  RefreshCw,
  Route,
  ShieldCheck,
  Siren,
  Sparkles,
  Sun,
  Trees,
  Users,
  WalletCards,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { IncidentReporting } from "./IncidentReporting";
import { TOOL_COSTS } from "./config";
import { getSelectedEntity, useCityStore } from "./store";
import type { BuildingEntity, RoadEntity, SimSpeed, Tool, ZoneEntity } from "./types";

const tools: { id: Tool; label: string; shortcut: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { id: "select", label: "Inspect", shortcut: "1", icon: MousePointer2 },
  { id: "road", label: "Road", shortcut: "2", icon: Route },
  { id: "residential", label: "Residential", shortcut: "3", icon: Home },
  { id: "commercial", label: "Commercial", shortcut: "4", icon: Building2 },
  { id: "industrial", label: "Industrial", shortcut: "5", icon: Factory },
  { id: "power", label: "Energy Works", shortcut: "6", icon: Zap },
  { id: "fire", label: "Fire Station", shortcut: "7", icon: Flame },
  { id: "park", label: "Park", shortcut: "8", icon: Trees },
  { id: "bulldoze", label: "Bulldoze", shortcut: "9", icon: Pickaxe },
];

const money = (value: number) => `${value < 0 ? "−" : ""}$${Math.abs(Math.round(value)).toLocaleString()}`;
const timeLabel = (hours: number) => {
  const whole = Math.floor(hours);
  const minutes = Math.floor((hours - whole) * 60);
  const suffix = whole >= 12 ? "PM" : "AM";
  return `${whole % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
};

function Metric({ icon: Icon, label, value, tone }: { icon: ComponentType<{ size?: number }>; label: string; value: string; tone?: string }) {
  return (
    <div className={`metric ${tone ?? ""}`}>
      <Icon size={15} />
      <div><span>{label}</span><strong>{value}</strong></div>
    </div>
  );
}

function DemandMeter({ code, label, value, color }: { code: string; label: string; value: number; color: string }) {
  return (
    <div className="demand-row" title={`${label} demand: ${value}%`}>
      <strong style={{ color }}>{code}</strong>
      <div className="demand-track"><i style={{ width: `${value}%`, background: color }} /></div>
      <span>{value}</span>
    </div>
  );
}

function SpeedControls() {
  const speed = useCityStore((state) => state.speed);
  const setSpeed = useCityStore((state) => state.setSpeed);
  const speeds: { value: SimSpeed; label: string }[] = [{ value: 0, label: "Pause" }, { value: 1, label: "Normal" }, { value: 2, label: "Fast" }, { value: 4, label: "Very fast" }];
  return (
    <div className="segmented speed-control" aria-label="Simulation speed">
      {speeds.map((item) => (
        <button key={item.value} className={speed === item.value ? "active" : ""} onClick={() => setSpeed(item.value)} title={item.label} aria-label={item.label}>
          {item.value === 0 ? <Pause size={14} fill="currentColor" /> : item.value === 1 ? <Play size={14} fill="currentColor" /> : <span>{item.value}×</span>}
        </button>
      ))}
    </div>
  );
}

function TimeControls() {
  const mode = useCityStore((state) => state.timeMode);
  const setMode = useCityStore((state) => state.setTimeMode);
  return (
    <div className="segmented time-control" aria-label="Lighting mode">
      <button className={mode === "auto" ? "active" : ""} onClick={() => setMode("auto")} title="Automatic time"><Clock3 size={14} /></button>
      <button className={mode === "day" ? "active" : ""} onClick={() => setMode("day")} title="Day"><Sun size={14} /></button>
      <button className={mode === "night" ? "active" : ""} onClick={() => setMode("night")} title="Night"><Moon size={14} /></button>
    </div>
  );
}

function ToolDock() {
  const activeTool = useCityStore((state) => state.activeTool);
  const setTool = useCityStore((state) => state.setTool);
  const funds = useCityStore((state) => state.funds);
  return (
    <nav className="tool-dock" aria-label="Build tools">
      <div className="dock-brand"><Hammer size={17} /><span>BUILD</span></div>
      {tools.map(({ id, label, shortcut, icon: Icon }) => {
        const cost = TOOL_COSTS[id];
        const disabled = cost > funds;
        return (
          <button key={id} className={`tool-button tool-${id} ${activeTool === id ? "active" : ""}`} onClick={() => setTool(id)} disabled={disabled} aria-label={label}>
            <Icon size={21} strokeWidth={1.9} />
            <span className="tool-name">{label}</span>
            <span className="tool-price">{cost ? money(cost) : "Inspect"}</span>
            <kbd>{shortcut}</kbd>
          </button>
        );
      })}
    </nav>
  );
}

function CityPulse() {
  const demand = useCityStore((state) => state.demand);
  const income = useCityStore((state) => state.income);
  const expenses = useCityStore((state) => state.expenses);
  const reason = useCityStore((state) => state.happinessReason);
  return (
    <aside className="city-pulse panel">
      <div className="panel-heading"><span>City pulse</span><Gauge size={15} /></div>
      <div className="demand-stack">
        <DemandMeter code="R" label="Residential" value={demand.residential} color="#65c77a" />
        <DemandMeter code="C" label="Commercial" value={demand.commercial} color="#62aee1" />
        <DemandMeter code="I" label="Industrial" value={demand.industrial} color="#e2ae4c" />
      </div>
      <div className="budget-mini">
        <span><b>Income</b><em className="positive">+{money(income)}</em></span>
        <span><b>Expenses</b><em>−${expenses.toLocaleString()}</em></span>
      </div>
      <p><Sparkles size={13} />{reason}</p>
    </aside>
  );
}

type IntegrationHealth = {
  configured: boolean;
  slack: { configured: boolean; connected: boolean; channelAccessible: boolean; error?: string };
  googleSheets: { configured: boolean; connected: boolean; spreadsheetAccessible: boolean; sheetAvailable: boolean; error?: string };
};

function EmergencyOperations() {
  const active = useCityStore((state) => state.activeIncident);
  const latest = useCityStore((state) => state.incidentHistory[0]);
  const incident = active ?? latest;
  const startRain = useCityStore((state) => state.startRain);
  const startFire = useCityStore((state) => state.startFire);
  const retry = useCityStore((state) => state.retryIncidentEvent);
  const selection = useCityStore((state) => state.selection);
  const buildings = useCityStore((state) => state.buildings);
  const [health, setHealth] = useState<IntegrationHealth | null>(null);
  const [checking, setChecking] = useState(false);
  const checkHealth = useCallback(async () => {
    setChecking(true);
    try { const response = await fetch("/api/integrations/health", { cache: "no-store" }); setHealth(await response.json()); }
    catch { setHealth({ configured: false, slack: { configured: false, connected: false, channelAccessible: false, error: "Health check unavailable." }, googleSheets: { configured: false, connected: false, spreadsheetAccessible: false, sheetAvailable: false, error: "Health check unavailable." } }); }
    finally { setChecking(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(checkHealth, 0); return () => window.clearTimeout(timer); }, [checkHealth]);
  const selectedName = selection?.kind === "building" ? buildings[selection.id]?.name : undefined;
  const duration = incident ? Math.round((incident.resolvedAt ? incident.resolvedAt - incident.startedAt : incident.elapsed * 1000) / 1000) : 0;
  return <aside className={`emergency-panel panel ${active ? `incident-${active.type}` : ""}`}>
    <div className="emergency-heading"><span><Siren size={16} />Emergency Operations</span><button onClick={checkHealth} title="Check integrations" disabled={checking}><RefreshCw size={13} className={checking ? "spin" : ""} /></button></div>
    <div className="integration-row">
      <span className={health?.slack.connected && health.slack.channelAccessible ? "online" : "offline"}>{health?.slack.connected && health.slack.channelAccessible ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}Slack</span>
      <span className={health?.googleSheets.connected && health.googleSheets.spreadsheetAccessible && health.googleSheets.sheetAvailable ? "online" : "offline"}>{health?.googleSheets.connected && health.googleSheets.spreadsheetAccessible && health.googleSheets.sheetAvailable ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}Sheets</span>
    </div>
    {!health?.configured && <p className="integration-note">Integration configuration is incomplete; city simulation remains available.</p>}
    <div className="disaster-actions">
      <button className="rain-action" onClick={startRain} disabled={Boolean(active)} title={active ? `Complete ${active.id} first` : "Begin heavy rain"}><CloudRain size={18} /><span>Heavy rain</span></button>
      <button className="fire-action" onClick={startFire} disabled={Boolean(active)} title={active ? `Complete ${active.id} first` : selectedName ? `Start fire at ${selectedName}` : "Automatically choose an eligible building"}><Flame size={18} /><span>Start fire</span></button>
    </div>
    {selectedName && !active && <p className="target-hint">Fire target: <b>{selectedName}</b></p>}
    {incident ? <>
      <div className="incident-summary"><div><small>{incident.type === "rain" ? "WEATHER INCIDENT" : "BUILDING FIRE"}</small><strong>{incident.id}</strong></div><span className={`severity ${incident.severity}`}>{incident.status}</span></div>
      <div className="incident-phase"><Radio size={13} /><span>{incident.phase}</span><time>{duration}s</time></div>
      <div className="incident-grid"><span><b>{incident.peakAffectedBuildingCount}</b>Affected</span><span><b>{incident.peakBlockedRoadCount}</b>Roads</span><span><b>{incident.peakPowerCapacityLoss}</b>MW lost</span><span><b>${Math.round(incident.economicLoss).toLocaleString()}</b>Loss</span></div>
      {incident.response && <div className="response-line"><Siren size={12} /><span>{incident.response.stationName}</span><b>{incident.response.status}</b></div>}
      <div className="incident-timeline">{incident.timeline.slice(-5).reverse().map((event) => <div key={event.id}>
        <i className={event.externalReportStatus} /><span>{event.message}</span>
        {event.externalReportStatus === "failed" && <button onClick={() => retry(event.id)} title={event.reportingError ?? "Retry report"}><RefreshCw size={11} /></button>}
      </div>)}</div>
      <div className="report-state"><span>Slack: <b className={incident.slackStatus}>{incident.slackStatus}</b></span><span>Sheet: <b className={incident.sheetLogged ? "sent" : incident.sheetStatus}>{incident.sheetLogged ? "logged" : incident.sheetStatus}</b></span></div>
    </> : <div className="operations-quiet"><ShieldCheck size={18} /><span>No active emergency</span><small>City systems are operating normally.</small></div>}
  </aside>;
}

function InspectorRow({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return <div className="inspector-row"><span>{label}</span><strong className={tone}>{value}</strong></div>;
}

function Inspector() {
  const selected = useCityStore(getSelectedEntity);
  const setSelection = useCityStore((state) => state.setSelection);
  const income = useCityStore((state) => state.income);
  const powerCapacity = useCityStore((state) => state.powerCapacity);
  const powerUsage = useCityStore((state) => state.powerUsage);
  if (!selected) return null;
  if ("connections" in selected) {
    const road = selected as RoadEntity;
    const directions = [[1, "North"], [2, "East"], [4, "South"], [8, "West"]].filter(([bit]) => road.connections & Number(bit)).map(([, name]) => name).join(", ") || "Dead end";
    return (
      <aside className="inspector panel">
        <div className="inspector-title"><span className="category-icon road"><Route size={18} /></span><div><small>TRANSPORT</small><h2>City Street</h2></div><button onClick={() => setSelection(null)} aria-label="Close inspector"><X size={17} /></button></div>
        <InspectorRow label="Connections" value={directions} />
        <InspectorRow label="Traffic" value={road.traffic > 5 ? "Busy" : road.traffic > 2 ? "Steady" : "Light"} />
        <InspectorRow label="Condition" value={`${road.condition}%`} tone="positive" />
        <InspectorRow label="Maintenance" value="$1 / cycle" />
        <div className="inspector-note"><ShieldCheck size={14} />Provides access to adjacent development.</div>
      </aside>
    );
  }
  if ("progress" in selected) {
    const zone = selected as ZoneEntity;
    return (
      <aside className="inspector panel">
        <div className="inspector-title"><span className={`category-icon ${zone.category}`}><Hammer size={18} /></span><div><small>{zone.category.toUpperCase()}</small><h2>Development Lot</h2></div><button onClick={() => setSelection(null)} aria-label="Close inspector"><X size={17} /></button></div>
        <InspectorRow label="Development" value={`${Math.round(zone.progress * 100)}%`} />
        <InspectorRow label="Road access" value={zone.roadAccess ? "Connected" : "Required"} tone={zone.roadAccess ? "positive" : "warning"} />
        <InspectorRow label="Power" value={zone.powered ? "Available" : "Waiting"} tone={zone.powered ? "positive" : "warning"} />
        <div className="progress-bar"><i style={{ width: `${Math.min(100, zone.progress * 100)}%` }} /></div>
      </aside>
    );
  }
  const building = selected as BuildingEntity;
  const residential = building.kind === "residential";
  const productive = building.kind === "commercial" || building.kind === "industrial";
  const maintenance = building.kind === "power" ? 60 : building.kind === "fire" ? 20 : building.kind === "park" ? 8 : 0;
  const tax = residential ? building.occupancy * 0.35 : productive ? building.jobsFilled * (building.kind === "commercial" ? 0.8 : 0.6) : 0;
  return (
    <aside className="inspector panel">
      <div className="inspector-title">
        <span className={`category-icon ${building.kind}`}>{building.kind === "power" ? <Zap size={18} /> : building.kind === "fire" ? <Flame size={18} /> : building.kind === "park" ? <Trees size={18} /> : building.kind === "residential" ? <Home size={18} /> : building.kind === "industrial" ? <Factory size={18} /> : <Landmark size={18} />}</span>
        <div><small>{building.kind.toUpperCase()}</small><h2>{building.name}</h2></div>
        <button onClick={() => setSelection(null)} aria-label="Close inspector"><X size={17} /></button>
      </div>
      {(residential || productive) && <InspectorRow label="Level" value={`${building.level} / 2`} />}
      {residential && <InspectorRow label="Occupancy" value={`${Math.round(building.occupancy)} / ${building.capacity}`} />}
      {productive && <InspectorRow label="Jobs filled" value={`${building.jobsFilled} / ${building.jobs}`} />}
      <InspectorRow label="Power" value={building.powered ? "Online" : "Offline"} tone={building.powered ? "positive" : "critical"} />
      <InspectorRow label="Condition" value={building.disasterStatus === "normal" ? "Normal" : building.disasterStatus.replaceAll("_", " ")} tone={building.disasterStatus === "normal" ? "positive" : building.disasterStatus === "burning" ? "critical" : "warning"} />
      {building.damage > 0 && <InspectorRow label="Damage" value={`${Math.round(building.damage)}%`} tone="critical" />}
      {building.outputMultiplier < 1 && <InspectorRow label="Economic output" value={`${Math.round(building.outputMultiplier * 100)}%`} tone="warning" />}
      {building.incidentId && <InspectorRow label="Incident" value={building.incidentId} tone="critical" />}
      <InspectorRow label="Road access" value={building.roadAccess ? "Connected" : "Missing"} tone={building.roadAccess ? "positive" : "warning"} />
      {building.kind === "power" && <InspectorRow label="Grid output" value={`${powerUsage} / ${powerCapacity} MW`} />}
      {building.kind === "fire" && <InspectorRow label="Service radius" value="5 tiles" />}
      {building.kind === "park" && <InspectorRow label="Happiness" value="+5 nearby" tone="positive" />}
      {building.kind === "industrial" && <InspectorRow label="Local impact" value="−3 happiness" tone="warning" />}
      {tax > 0 && <InspectorRow label="Tax contribution" value={`+$${Math.round(tax)} / cycle`} tone="positive" />}
      {maintenance > 0 && <InspectorRow label="Maintenance" value={`$${maintenance} / cycle`} />}
      {(residential || productive) && building.level === 1 && (
        <><div className="upgrade-label"><span>Upgrade readiness</span><b>{Math.min(100, Math.round((building.age / 45) * 100))}%</b></div><div className="progress-bar"><i style={{ width: `${Math.min(100, (building.age / 45) * 100)}%` }} /></div></>
      )}
      {building.kind === "cityHall" && <div className="inspector-note"><CircleDollarSign size={14} />City income this cycle: {money(income)}</div>}
    </aside>
  );
}

function CameraMenu() {
  const command = useCityStore((state) => state.commandCamera);
  const presets = [
    { id: "overview" as const, label: "Overview", icon: Map },
    { id: "downtown" as const, label: "Downtown", icon: Building2 },
    { id: "homes" as const, label: "Homes", icon: Home },
    { id: "industry" as const, label: "Industry", icon: Factory },
    { id: "waterfront" as const, label: "Waterfront", icon: Sun },
  ];
  return (
    <div className="camera-menu panel">
      <div className="camera-label"><Camera size={15} /><span>VIEWS</span></div>
      {presets.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => command(id)} title={label}><Icon size={16} /><span>{label}</span></button>)}
    </div>
  );
}

function Welcome() {
  const onboarding = useCityStore((state) => state.onboarding);
  const setOnboarding = useCityStore((state) => state.setOnboarding);
  if (!onboarding) return null;
  return (
    <div className="modal-backdrop welcome-backdrop">
      <section className="welcome-panel">
        <div className="welcome-seal"><Landmark size={28} /></div>
        <span className="eyebrow">OFFICE OF THE MAYOR</span>
        <h1>Welcome to<br /><b>Meridian Bay</b></h1>
        <p>A growing waterfront city is ready for its next chapter. Connect new districts, balance jobs and homes, and keep the lights on.</p>
        <div className="welcome-goals">
          <span><Route size={16} />Connect zones</span><span><Zap size={16} />Provide power</span><span><Heart size={16} />Grow happiness</span>
        </div>
        <button className="primary-action" onClick={() => setOnboarding(false)}><Hammer size={17} />Start building</button>
      </section>
    </div>
  );
}

function ResetDialog() {
  const open = useCityStore((state) => state.resetConfirm);
  const setOpen = useCityStore((state) => state.setResetConfirm);
  const reset = useCityStore((state) => state.reset);
  if (!open) return null;
  return (
    <div className="modal-backdrop">
      <section className="confirm-panel panel">
        <div className="confirm-icon"><RotateCcw size={22} /></div>
        <h2>Reset Meridian Bay?</h2>
        <p>This returns the city to its original seeded layout and clears every expansion.</p>
        <div><button className="secondary-action" onClick={() => setOpen(false)}>Cancel</button><button className="danger-action" onClick={reset}>Reset city</button></div>
      </section>
    </div>
  );
}

export function GameUI() {
  const funds = useCityStore((state) => state.funds);
  const population = useCityStore((state) => state.population);
  const jobs = useCityStore((state) => state.jobs);
  const jobsFilled = useCityStore((state) => state.jobsFilled);
  const happiness = useCityStore((state) => state.happiness);
  const powerUsage = useCityStore((state) => state.powerUsage);
  const powerCapacity = useCityStore((state) => state.powerCapacity);
  const income = useCityStore((state) => state.income);
  const expenses = useCityStore((state) => state.expenses);
  const time = useCityStore((state) => state.timeOfDay);
  const alert = useCityStore((state) => state.alert);
  const setTool = useCityStore((state) => state.setTool);
  const togglePause = useCityStore((state) => state.togglePause);
  const commandCamera = useCityStore((state) => state.commandCamera);
  const setResetConfirm = useCityStore((state) => state.setResetConfirm);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const tool = tools.find((item) => item.shortcut === event.key)?.id;
      if (tool) setTool(tool);
      if (event.key === "Escape") setTool("select");
      if (event.code === "Space") { event.preventDefault(); togglePause(); }
      if (event.key.toLowerCase() === "r") commandCamera("overview");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [commandCamera, setTool, togglePause]);
  return (
    <div className="game-ui">
      <header className="top-bar">
        <div className="city-identity"><span className="brand-mark">M</span><div><strong>Meridian Bay</strong><span>WATERFRONT DISTRICT</span></div></div>
        <div className="metrics">
          <Metric icon={WalletCards} label="Treasury" value={money(funds)} tone={funds < 1000 ? "critical" : "money"} />
          <Metric icon={Users} label="Population" value={population.toLocaleString()} />
          <Metric icon={Building2} label="Jobs" value={`${jobsFilled} / ${jobs}`} />
          <Metric icon={Heart} label="Happiness" value={`${Math.round(happiness)}%`} tone="happy" />
          <Metric icon={Zap} label="Power" value={`${powerUsage} / ${powerCapacity}`} tone={powerUsage >= powerCapacity ? "critical" : "power"} />
          <Metric icon={CircleDollarSign} label="Net flow" value={`${income - expenses >= 0 ? "+" : ""}${money(income - expenses)}`} tone={income >= expenses ? "positive" : "critical"} />
        </div>
        <div className="top-controls"><div className="city-time"><Clock3 size={14} /><span>{timeLabel(time)}</span></div><TimeControls /><SpeedControls /><button className="icon-action" onClick={() => setResetConfirm(true)} title="Reset city"><RotateCcw size={16} /></button></div>
      </header>
      {alert && <div className="alert-banner"><Zap size={15} /><span>{alert}</span></div>}
      <CityPulse />
      <EmergencyOperations />
      <CameraMenu />
      <Inspector />
      <ToolDock />
      <Welcome />
      <ResetDialog />
      <IncidentReporting />
    </div>
  );
}
