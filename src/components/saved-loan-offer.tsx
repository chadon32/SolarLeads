"use client";

import { useState } from "react";
import { LoanOfferCheck } from "@/components/loan-offer-check";
import { EMPTY_LOAN_OFFER } from "@/lib/loan-offer";

export function SavedLoanOffer({ annualSavings, layout }: { annualSavings: number; layout: string }) {
  const [draft, setDraft] = useState(EMPTY_LOAN_OFFER);
  return <LoanOfferCheck annualSavings={annualSavings} layout={layout} draft={draft} onChange={setDraft} />;
}
