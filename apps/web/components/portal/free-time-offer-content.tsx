import { Button } from "@/components/ui/ui";
import { freeTimeOfferText, type FreeTimeOfferCopy } from "@/lib/portal-free-time";

export function FreeTimeOfferContent({
  minutes,
  copy,
  busy,
  error,
  onClaim,
  onDismiss,
}: {
  minutes: number;
  copy: FreeTimeOfferCopy;
  busy: boolean;
  error: string;
  onClaim: () => void;
  onDismiss: () => void;
}) {
  return (
    <>
      <p className="public-free-time-eyebrow">{copy.eyebrow}</p>
      <h2 id="free-time-title">{freeTimeOfferText(copy.title, minutes)}</h2>
      <p>{freeTimeOfferText(copy.description, minutes)}</p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="public-free-time-actions">
        <Button kind="primary" busy={busy} onClick={onClaim}>
          {copy.claimLabel}
        </Button>
        <Button onClick={onDismiss}>{copy.dismissLabel}</Button>
      </div>
    </>
  );
}
