export interface ReviewActionInput {
  bundleUnavailable: boolean;
  busy: boolean;
  phoneLength: number;
  hasSelection: boolean;
  compact: boolean;
  priceLabel?: string;
}

export interface ReviewActionState {
  disabled: boolean;
  label: string;
}

/** Keep unavailable-bundle messaging and the review action in the same state. */
export function reviewActionState(input: ReviewActionInput): ReviewActionState {
  if (input.bundleUnavailable) {
    return { disabled: true, label: "Refresh offers to continue" };
  }

  const disabled = input.busy || input.phoneLength < 9 || !input.hasSelection;
  if (input.busy) return { disabled, label: "Checking…" };
  if (input.compact) return { disabled, label: `Review ${input.priceLabel ?? "GHS 0.00"}` };
  return { disabled, label: "Continue to payment" };
}
