const paths = {
  stay: "M4 19V5m0 11h16m0 3v-7h-9v4m-7-6h4v6",
  staff: "M8 6H5v15h14V6h-3m-8-2h8v4H8zM8 12h8m-8 4h6",
  dashboard: "M4 20V4h16v16zM8 16v-4m4 4V8m4 8v-6",
  platform: "m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5",
};

export function AreaIcon({ icon }: { icon: keyof typeof paths }) {
  return (
    <span className="grid size-11 place-items-center rounded-xl bg-accent text-primary">
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={paths[icon]} />
      </svg>
    </span>
  );
}
