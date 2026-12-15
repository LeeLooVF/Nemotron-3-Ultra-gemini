// ============================================================================
// TYPES STRICTS — SuperMarket U Tycoon v26 (Vite + TypeScript + Capacitor)
// ============================================================================

export type DepartmentType = 'global' | 'aisle' | 'trad' | 'service';
export type EmployeeRarity = 'COMMUN' | 'RARE' | 'EPIQUE' | 'LEGENDAIRE';
export type GamePhase = 'PREP' | 'OPEN' | 'CLOSED';
export type SpeedMult = 1 | 2 | 5 | 10;
export type TabId = 'amelioration' | 'employes' | 'produits' | 'drive' | 'performance';
export type ProductFilterStatus = 'all' | 'implanted' | 'unlocked' | 'locked';
export type CameraTarget = 'magasin' | 'caisses' | 'frais' | 'rayons' | 'reserve' | 'prepa' | 'drive' | 'parking' | 'employes' | 'global';

export interface DepartmentConfig {
  id: string;
  name: string;
  short: string;
  icon: string;
  color: string;
  type: DepartmentType;
  related: string[];
}

export interface UpgradeCategoryConfig {
  id: string;
  name: string;
  icon: string;
  desc: string;
}

export interface UpgradeEffect {
  attractiveness?: number;
  customerFlow?: number;
  satisfaction?: number;
  morale?: number;
  endurance?: number;
  basketSize?: number;
  checkoutSpeed?: number;
  checkoutCap?: number;
  driveSpeed?: number;
  driveCap?: number;
  driveValue?: number;
  globalSalesMult?: number;
  globalMarginBonus?: number;
  restockSpeed?: number;
  stockCap?: number;
  wasteRed?: number;
  marginBonus?: number;
  salesMult?: number;
  deliverySpeed?: number;
  reserveCap?: number;
  allDeptStockCap?: number;
  elecReduction?: number;
  gasReduction?: number;
}

export interface UpgradeConfig {
  id: string;
  cat: string;
  dept: string;
  name: string;
  icon: string;
  maxLvl: number;
  baseCost: number;
  baseTime: number;
  costMult?: number;
  minStoreLevel?: number;
  isMajor?: boolean;
  effect: UpgradeEffect;
  desc: string;
}

export interface RarityConfig {
  id: EmployeeRarity;
  label: string;
  color: string;
  bg: string;
  maxLevel: number;
  starFragReq: number;
  recruitCost: number;
  mult: number;
}

export interface RoleEquipmentConfig {
  id: string;
  name: string;
  icon: string;
  stat: 'vitesse' | 'qualite' | 'endurance' | 'satisfaction';
}

export interface EmployeeBaseStats {
  vitesse: number;
  qualite: number;
  endurance: number;
  efficacite: number;
  satisfaction: number;
  moral: number;
}

export interface EmployeeSkillConfig {
  name: string;
  icon: string;
  desc: string;
  tiers: number[];
}

export interface EmployeeConfig {
  id: string;
  name: string;
  specialty: string;
  rarity: EmployeeRarity;
  unlockLevel: number;
  starterOwned: boolean;
  img: string;
  avatarColors: [string, string];
  basePower: number;
  powerPerStar: number;
  fragReq: number;
  stats: EmployeeBaseStats;
  statGrowth: EmployeeBaseStats;
  bonusSales: number;
  bonusSalesGrowth: number;
  bonusMargin: number;
  bonusMarginGrowth: number;
  skill: EmployeeSkillConfig;
}

export interface ArticlePlancheConfig {
  id: number;
  file: string;
  driveId: string;
  dept?: string;
  title?: string;
}

export interface ProductConfig {
  id: string;
  num: number;
  name: string;
  dept: string;
  icon: string;
  planche: number;
  col: number;
  row: number;
  unlockLvl: number;
  marginPct: number;
  sellPrice: number;
  buyPrice: number;
  implantCost: number;
  demand: number;
  starter: boolean;
}

// --- Plan isométrique & Sprites ---

export interface MapMetaConfig {
  w: number;
  h: number;
  showPlinth: boolean;
  showSun: boolean;
}

export interface LayoutFloor {
  id: string;
  name: string;
  gx: number;
  gy: number;
  w: number;
  d: number;
  style: string;
  color: string;
  stroke: string;
}

export interface LayoutWall {
  id: string;
  name: string;
  gx: number;
  gy: number;
  w: number;
  d: number;
  h: number;
  style: string;
}

export interface LayoutObject {
  id: string;
  type: string;
  gx: number;
  gy: number;
  w: number;
  d: number;
  gz: number;
  h: number;
  scale: number;
  flipX: boolean;
  label: string;
  cat: string;
  badgeBg: string;
  boxColor: string;
  rot: number;
}

export interface CustomLayoutConfig {
  version: number;
  map: MapMetaConfig;
  floors: LayoutFloor[];
  walls: LayoutWall[];
  objects: LayoutObject[];
}

export interface SpriteRenderConfig {
  wMul: number;
  wAdd: number;
  ay: number;
  bz: number;
  sh: number;
}

export interface DeptAnchor {
  gx: number;
  gy: number;
  role: 'walk' | 'pallet' | 'trolley' | 'stand' | 'box' | 'cashier';
}

export interface ZoneClickInfo {
  id: string;
  name: string;
  cat: string;
}

// --- État de la partie ---

export interface EmployeeState {
  owned: boolean;
  level: number;
  stars: number;
  fragments: number;
  assignedDept: string | null;
  equipLevels: [number, number, number, number];
}

export interface ManuJob {
  upgradeId: string;
  name: string;
  dept: string;
  isMajor: boolean;
  targetLevel: number;
  totalTime: number;
  remainingTime: number;
}

export interface Delivery {
  qty: number;
  remaining: number;
  total: number;
}

export interface DriveOrder {
  time: string;
  items: number;
  amount: number;
}

export interface DailyStats {
  revenue: number;
  cogs: number;
  profit: number;
  cashIn: number;
  itemsSold: number;
  checkouts: number;
  driveDeliveries: number;
  wasteLoss: number;
  byDept: Record<string, number>;
}

export interface MonthlyStats {
  revenue: number;
  cogs: number;
  suppliersPaidAuto: number;
  suppliersPaidEarly: number;
  grossMargin: number;
  cashIn: number;
  itemsSold: number;
  checkouts: number;
  driveDeliveries: number;
  wasteLoss: number;
  byDept: Record<string, number>;
}

export interface AnnualStats {
  revenue: number;
  fournisseurs: number;
  electricite: number;
  gaz: number;
  eauEntretien: number;
  salaires: number;
  loyerAssurance: number;
  netBeforeAnnualTax: number;
  itemsSold: number;
  checkouts: number;
  driveDeliveries: number;
  monthsCompleted: number;
}

export interface MonthlyExpenses {
  fournisseurs: number;
  fournisseursTotal: number;
  fournisseursAuto: number;
  fournisseursDejaPayes: number;
  electricite: number;
  gaz: number;
  eauEntretien: number;
  salaires: number;
  loyerAssurance: number;
  totalFixes: number;
  totalCharges: number;
}

export interface MonthSummary extends MonthlyStats {
  year: number;
  month: number;
  expenses: MonthlyExpenses;
  netResult: number;
  overdraft?: boolean;
  isPreview?: boolean;
}

export interface AnnualCharges {
  year: number;
  monthsCompleted: number;
  annualRevenue: number;
  projectedNetBeforeTax: number;
  impotSocietes: number;
  cfeTascom: number;
  cotisationsEntreprise: number;
  totalAnnuel: number;
  netAfterAnnualTax: number;
}

export interface AnnualSummary extends AnnualStats {
  year: number;
  charges: AnnualCharges;
  overdraft?: boolean;
  isPreview?: boolean;
}

export interface UIFlags {
  overlayLighting: boolean;
  overlayThermal: boolean;
}

export interface GameState {
  money: number;
  xp: number;
  storeLevel: number;
  day: number;
  month: number;
  year: number;
  timeMin: number;
  speedMult: SpeedMult;
  paused: boolean;
  reserveStock: number;
  pendingDeliveries: Delivery[];
  driveOrders: DriveOrder[];
  manuQueue: ManuJob[];
  upgrades: Record<string, number>;
  employees: Record<string, EmployeeState>;
  sectorManagers: Record<string, string>;
  implantedProducts: Record<string, boolean>;
  stocks: Record<string, number>;
  dailyStats: DailyStats;
  monthlyStats: MonthlyStats;
  annualStats: AnnualStats;
  monthHistory: MonthSummary[];
  annualHistory: AnnualSummary[];
  ui: UIFlags;
}

// --- Calculs dérivés ---

export interface SpecializationInfo {
  mult: number;
  status: 'unassigned' | 'specialty' | 'related' | 'offpost';
  label: string;
  badgeClass: string;
}

export interface EmployeeComputedStats extends EmployeeBaseStats {
  salesBonus: number;
  marginBonus: number;
  skillBonusPct: number;
  spec: SpecializationInfo;
}

export interface SectorManagerBonus {
  mult: number;
  pct: number;
  empName: string | null;
  isSpec: boolean;
}

export interface DeptBonus {
  salesMult: number;
  marginBonus: number;
  restockSpeed: number;
  wasteRed: number;
  staffCount: number;
}

export interface StoreMetrics {
  customerFlow: number;
  attractiveness: number;
  satisfaction: number;
  morale: number;
  basketSize: number;
  checkoutSpeed: number;
  checkoutCap: number;
  driveSpeed: number;
  driveCap: number;
  driveValue: number;
  globalRestock: number;
  globalSalesMult: number;
  globalMarginBonus: number;
  deptBonuses: Record<string, DeptBonus>;
}

export interface ProfitabilityStatus {
  isProfitable: boolean;
  cashSafe: boolean;
  netMonth: number;
  marginRate: number;
  provisionNeeded: number;
  cashInMonth: number;
  grossMarginMonth: number;
}

export interface ActionResult {
  ok: boolean;
  msg?: string;
}

// --- Événements du moteur ---

export interface ToastPayload {
  icon: string;
  text: string;
}

export interface FloatTextPayload {
  zone: string;
  text: string;
  color: string;
}

export interface DayEndPayload {
  day: number;
  stats: DailyStats;
}

export interface GameEvents {
  stateChanged: void;
  toast: ToastPayload;
  floatText: FloatTextPayload;
  dayEnd: DayEndPayload;
  monthEnd: MonthSummary;
  yearEnd: AnnualSummary;
}

// --- Constantes d'équilibrage ---

export interface GameBalanceConfig {
  dayStartMin: number;
  dayOpenMin: number;
  dayCloseMin: number;
  realSecondsPerGameDay: number;
  supplierAutoPayRatio: number;
  maxStoreLevel: number;
}

export const DEFAULT_GAME_CONFIG: GameBalanceConfig = {
  dayStartMin: 180,
  dayOpenMin: 510,
  dayCloseMin: 1200,
  realSecondsPerGameDay: 600,
  supplierAutoPayRatio: 0.85,
  maxStoreLevel: 50
};
