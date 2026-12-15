import type { DepartmentConfig } from '../types';

export const DEPARTMENTS: DepartmentConfig[] = [
  { id: 'direction', name: 'Direction / Magasin', short: 'Direction', icon: '👑', color: '#f59e0b', type: 'global', related: [] },
  { id: 'epicerie', name: 'Épicerie', short: 'Épicerie', icon: '🥫', color: '#ea580c', type: 'aisle', related: ['bazar', 'hygiene', 'liquide'] },
  { id: 'frais', name: 'Frais', short: 'Frais', icon: '🥛', color: '#0284c7', type: 'aisle', related: ['fromagerie', 'charcuterie', 'fruits_legumes'] },
  { id: 'fruits_legumes', name: 'Fruits & Légumes', short: 'Fruits & Lég.', icon: '🍎', color: '#16a34a', type: 'aisle', related: ['frais', 'boulangerie'] },
  { id: 'liquide', name: 'Liquide', short: 'Liquide', icon: '🥤', color: '#2563eb', type: 'aisle', related: ['alcool', 'epicerie', 'reserve'] },
  { id: 'alcool', name: 'Alcool', short: 'Alcool', icon: '🍷', color: '#7c3aed', type: 'aisle', related: ['liquide', 'epicerie'] },
  { id: 'hygiene', name: 'Hygiène & Beauté', short: 'Hygiène', icon: '🧴', color: '#ec4899', type: 'aisle', related: ['bazar', 'epicerie'] },
  { id: 'bazar', name: 'Bazar', short: 'Bazar', icon: '🧺', color: '#d97706', type: 'aisle', related: ['hygiene', 'epicerie'] },
  { id: 'boucherie', name: 'Boucherie', short: 'Boucherie', icon: '🥩', color: '#dc2626', type: 'trad', related: ['charcuterie', 'poissonnerie'] },
  { id: 'fromagerie', name: 'Fromagerie', short: 'Fromagerie', icon: '🧀', color: '#ca8a04', type: 'trad', related: ['frais', 'charcuterie'] },
  { id: 'poissonnerie', name: 'Poissonnerie', short: 'Poissonnerie', icon: '🐟', color: '#0891b2', type: 'trad', related: ['boucherie', 'frais'] },
  { id: 'charcuterie', name: 'Charcuterie', short: 'Charcuterie', icon: '🍖', color: '#b91c1c', type: 'trad', related: ['boucherie', 'fromagerie'] },
  { id: 'boulangerie', name: 'Boulangerie', short: 'Boulangerie', icon: '🥖', color: '#b45309', type: 'trad', related: ['fruits_legumes', 'epicerie'] },
  { id: 'caisses', name: 'Caisses', short: 'Caisses', icon: '🛒', color: '#0ea5e9', type: 'service', related: ['drive', 'direction'] },
  { id: 'drive', name: 'Drive', short: 'Drive', icon: '🚚', color: '#059669', type: 'service', related: ['reserve', 'caisses'] },
  { id: 'reserve', name: 'Réserve', short: 'Réserve', icon: '📦', color: '#64748b', type: 'service', related: ['drive', 'liquide'] }
];

export const DEPARTMENTS_BY_ID: Record<string, DepartmentConfig> = Object.fromEntries(
  DEPARTMENTS.map(d => [d.id, d])
);
