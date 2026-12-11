/**
 * Shown for every bad applicant link, whatever the reason, so trying links
 * reveals nothing about which ones exist.
 */
export default function InvalidLink() {
  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
      <h1 className="text-2xl tracking-tight">This link is not valid or has expired.</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        A link stops working when the viewing starts, 14 days after it was sent, when the viewing is cancelled, or
        when a newer email about the viewing has been sent. Please contact the letting agency if you need a new link.
      </p>
    </main>
  );
}
