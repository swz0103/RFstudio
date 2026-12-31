import type {NumericVector} from './network';
/** Terms of one direction in the order they are stored. */
export const ERROR_TERMS=['directivity','sourceMatch','reflectionTracking','loadMatch','transmissionTracking','isolation'] as const;
/** Two-port calibration as a network analyzer keeps it in the file of its state. `terms` holds real and imaginary parts:
 * for every frequency the six terms of the forward direction, then those of the reverse one. */
export interface InstrumentState{readonly freqHz:NumericVector;readonly terms:NumericVector;
 /** Uncorrected reading of the thru, S11 S12 S21 S22, when the file has it. */readonly thru?:NumericVector|undefined}
