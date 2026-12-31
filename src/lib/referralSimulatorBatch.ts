import type { ReferralSimulationInput, SimulationResult } from '../../shared/commercial/referralSimulator';

export const canUseReferralSimulator = (role: string) => ['super_admin', 'commercial', 'compliance'].includes(role);

export interface SimulationRow {
  input: ReferralSimulationInput;
  result?: SimulationResult;
  error?: string;
}

/** Each market uses an independent private API call; avoids exhausting D1 query budgets
 * in one request and preserves partial results rather than presenting failed tests as blocked. */
export async function runReferralSimulationBatch(
  inputs: ReferralSimulationInput[],
  evaluate: (input: ReferralSimulationInput) => Promise<SimulationResult>,
  onRow: (row: SimulationRow) => void,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (isCurrent() && next < inputs.length) {
      const input = inputs[next++];
      let row: SimulationRow;
      try { row = { input, result: await evaluate(input) }; }
      catch (error) { row = { input, error: error instanceof Error ? error.message : 'Simulation failed.' }; }
      if (isCurrent()) onRow(row);
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, inputs.length) }, worker));
}

