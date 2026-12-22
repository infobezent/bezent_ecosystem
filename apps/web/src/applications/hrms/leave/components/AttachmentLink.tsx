export interface AttachmentLinkProps {
  url?: string | null;
  name?: string | null;
}

/** The supporting document on a leave request, such as a medical certificate. */
export function AttachmentLink({ url, name }: AttachmentLinkProps) {
  if (!url) return null;
  return (
    <div>
      <a href={url} target="_blank" rel="noopener noreferrer" className="ess-leave-attachment-link">
        {name || 'View supporting document'}
      </a>
    </div>
  );
}
