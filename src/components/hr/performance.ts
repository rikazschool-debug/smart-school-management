import { lz } from "@/i18n/ws18";

export type PerformanceCriterion = {
  key: string;
  label: string;
  weight: number;
  max: number;
};
export const PERFORMANCE_STATUS: Record<string, string> = lz({
  assigned: "prf.50",
  submitted: "prf.51",
  returned: "prf.52",
  reviewed: "prf.53",
  published: "prf.54",
  acknowledged: "prf.55",
  objected: "prf.56",
  resolved: "prf.57",
});
