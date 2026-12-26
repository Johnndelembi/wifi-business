/** Shared guest-facing identity used by the live portal and the owner's phone preview. */
export function PortalBrand({
  accountName,
  brandMark,
  logoUrl,
  logoPosition = "left",
  eyebrowText,
  title,
  message,
  announcementText,
  preview = false,
}: {
  accountName: string;
  brandMark: string;
  logoUrl?: string | null;
  logoPosition?: "left" | "center" | "right" | "hidden";
  eyebrowText: string;
  title: string;
  message: string;
  announcementText: string;
  preview?: boolean;
}) {
  return (
    <div className="portal-identity">
      <div className="portal-identity-top" data-logo-position={logoPosition}>
        {logoPosition === "hidden" ? null : logoUrl ? (
          // The owner upload is served through HashiNet's same-origin image endpoint.
          // biome-ignore lint/performance/noImgElement: Captive browsers must fetch this exact route without image optimization.
          <img className="portal-brand-image" src={logoUrl} alt={`${accountName} logo`} />
        ) : (
          <span className="portal-brand-mark" aria-hidden="true">
            {brandMark}
          </span>
        )}
        <span className="portal-business-name">{accountName}</span>
      </div>
      {eyebrowText ? <p className="portal-eyebrow">{eyebrowText}</p> : null}
      {preview ? (
        <h3 className="portal-hero-title">{title}</h3>
      ) : (
        <h1 className="portal-hero-title" id="guest-portal-title">
          {title}
        </h1>
      )}
      <p className="portal-hero-message">{message}</p>
      {announcementText ? <p className="portal-announcement">{announcementText}</p> : null}
    </div>
  );
}
