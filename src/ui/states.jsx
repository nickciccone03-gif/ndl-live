// Loading, empty and error states, shared by every screen.
export function Loading({ label = "Loading" }) {
  return <div class="state" role="status" aria-label={label}>
    <div class="skeleton wide" /><div class="skeleton mid" /><div class="skeleton short" />
  </div>;
}

export function Empty({ title, children }) {
  return <div class="state"><h3>{title}</h3>{children ? <p>{children}</p> : null}</div>;
}

export function Failed({ title, children }) {
  return <div class="state error" role="alert"><h3>{title}</h3>{children ? <p>{children}</p> : null}</div>;
}

/** A module: heading, yard-line rule, content. */
export function Module({ title, meta, children, id }) {
  return <section class="module" aria-labelledby={id ? `${id}-h` : undefined} id={id}>
    <div class="module-head"><h2 id={id ? `${id}-h` : undefined}>{title}</h2>{meta ? <span class="meta">{meta}</span> : null}</div>
    <div class="yard" aria-hidden="true" />
    {children}
  </section>;
}
