import { inputClass } from "./ui";

/** Plain GET form: the search lives in the URL, so results are shareable and survive reloads. */
export function SearchBar({
  label,
  placeholder,
  defaultValue,
  children,
}: {
  label: string;
  placeholder: string;
  defaultValue: string;
  children?: React.ReactNode;
}) {
  return (
    <form role="search" className="flex flex-wrap items-end gap-3">
      <label className="min-w-64 flex-1">
        <span className="sr-only">{label}</span>
        <input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={placeholder}
          className={inputClass}
        />
      </label>
      {children}
      <button
        type="submit"
        className="rounded-xl bg-ink-900 px-5 py-2.5 text-sm font-semibold text-paper hover:bg-ink-800"
      >
        Buscar
      </button>
    </form>
  );
}
