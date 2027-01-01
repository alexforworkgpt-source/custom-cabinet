// A new copy must never target an existing subscription.
export function tariffPurchaseTarget(asCopy?: boolean, subscriptionId?: number) {
  return asCopy ? { as_copy: true as const } : { subscription_id: subscriptionId };
}
