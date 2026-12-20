import type { Actor, OpResult, Snapshot } from '../../shared/domain';
import type { OperationName } from '../../shared/ops';
import type {
  AddBundleInput,
  ClaimBundleInput,
  ConfirmDeliveryInput,
  CreateNeedInput,
  ReleaseClaimInput,
  RerouteClaimInput,
  UpdateNeedInput,
} from '../../shared/ops';

export type ApiMode = 'demo' | 'cloud';

/**
 * What the UI needs from a backend. Two implementations:
 *  - cloudApi: AWS AppSync → Lambda → DynamoDB (real deployment)
 *  - demoApi:  the same shared operations against an in-browser store
 */
export interface BlanketApi {
  mode: ApiMode;
  loadSnapshot(): Promise<Snapshot>;
  /** Called whenever anything changes (any user, any tab). Returns an unsubscribe fn. */
  subscribe(onChange: (event?: OpResult) => void): () => void;

  claimBundle(actor: Actor, input: ClaimBundleInput): Promise<OpResult>;
  releaseClaim(actor: Actor, input: ReleaseClaimInput): Promise<OpResult>;
  markPickedUp(actor: Actor, input: { claimId: string }): Promise<OpResult>;
  confirmDelivery(actor: Actor, input: ConfirmDeliveryInput): Promise<OpResult>;
  rerouteClaim(actor: Actor, input: RerouteClaimInput): Promise<OpResult>;
  acknowledgeAlert(actor: Actor, input: { claimId: string }): Promise<OpResult>;
  updateNeed(actor: Actor, input: UpdateNeedInput): Promise<OpResult>;
  createNeed(actor: Actor, input: CreateNeedInput): Promise<OpResult>;
  addBundle(actor: Actor, input: AddBundleInput): Promise<OpResult>;
  seedDemoData(actor: Actor, input: { reset?: boolean }): Promise<OpResult>;
  /** Any other stock operation by name (passport, radar, rescue, admin). Same rules engine, same guarantees. */
  op(name: OperationName, actor: Actor, input: Record<string, unknown>): Promise<OpResult>;
}
