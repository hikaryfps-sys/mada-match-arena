import { z } from "zod";
import { MIN_DEPOSIT_AR, MIN_WITHDRAWAL_AR } from "./economy";

export const depositAmountSchema = z.number().int().min(MIN_DEPOSIT_AR, "Dépôt minimum : 1 000 Ar").max(50000000);
export const withdrawalAmountSchema = z.number().int().min(MIN_WITHDRAWAL_AR, "Retrait minimum : 2 000 Ar").max(50000000);