import { useFloatingMenu } from "@veca/ui/src/useFloatingMenu";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Field } from "./ui";
import "./month-picker.css";

const months = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const columns = 3;

function monthValue(year: number, month: number) {
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}`;
}

export function MonthPicker({
  label,
  value,
  currentMonth,
  onChange,
}: {
  label: string;
  value: string;
  currentMonth: string;
  onChange: (month: string) => void;
}) {
  const id = useId();
  const panelId = `${id}-months`;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const [active, setActive] = useState(0);
  const [selectedYear, selectedMonth] = value.split("-").map(Number);
  const selectedLabel =
    value && `${months[selectedMonth - 1]} de ${selectedYear}`;

  useFloatingMenu(open, true, trigger, panel);
  useLayoutEffect(() => {
    if (open)
      panel.current
        ?.querySelector<HTMLButtonElement>("[data-month][tabindex='0']")
        ?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function showMonths() {
    const [initialYear, initialMonth] = (value || currentMonth)
      .split("-")
      .map(Number);
    setYear(initialYear);
    setActive(initialMonth - 1);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function choose(month: string) {
    if (month !== value) onChange(month);
    close();
  }

  return (
    <Field label={label} htmlFor={id}>
      <div
        className="month-picker"
        ref={root}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setOpen(false);
        }}
        onKeyDown={(event) => {
          if (open && event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <button
          ref={trigger}
          id={id}
          type="button"
          className="month-picker-trigger"
          aria-label={`${label}, ${selectedLabel || "todos los periodos"}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => (open ? close() : showMonths())}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && !open) {
              event.preventDefault();
              showMonths();
            }
          }}
        >
          <span>{selectedLabel || "Todos los periodos"}</span>
          <CalendarDays size={17} aria-hidden="true" />
        </button>
        {open && (
          <div
            ref={panel}
            id={panelId}
            className="month-picker-panel"
            popover="manual"
            role="dialog"
            aria-label={label}
          >
            <div className="month-picker-year">
              <button
                type="button"
                aria-label="Año anterior"
                disabled={year <= 1}
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <strong aria-live="polite">{year}</strong>
              <button
                type="button"
                aria-label="Año siguiente"
                disabled={year >= 9999}
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </div>
            <div
              className="month-picker-months"
              role="group"
              aria-label={`Meses de ${year}`}
              onKeyDown={(event) => {
                let next: number;
                switch (event.key) {
                  case "ArrowLeft":
                    next = active - 1;
                    break;
                  case "ArrowRight":
                    next = active + 1;
                    break;
                  case "ArrowUp":
                    next = active - columns;
                    break;
                  case "ArrowDown":
                    next = active + columns;
                    break;
                  case "Home":
                    next = 0;
                    break;
                  case "End":
                    next = months.length - 1;
                    break;
                  default:
                    return;
                }
                event.preventDefault();
                const buttons =
                  event.currentTarget.querySelectorAll<HTMLButtonElement>(
                    "[data-month]",
                  );
                buttons[next]?.focus();
              }}
            >
              {months.map((month, index) => {
                const option = monthValue(year, index);
                return (
                  <button
                    key={month}
                    type="button"
                    data-month
                    aria-label={`${month} de ${year}`}
                    aria-pressed={value === option}
                    aria-current={currentMonth === option ? "date" : undefined}
                    tabIndex={active === index ? 0 : -1}
                    onFocus={() => setActive(index)}
                    onClick={() => choose(option)}
                  >
                    {month.slice(0, 3)}
                  </button>
                );
              })}
            </div>
            {value && (
              <button
                type="button"
                className="month-picker-clear"
                onClick={() => choose("")}
              >
                Quitar filtro
              </button>
            )}
          </div>
        )}
      </div>
    </Field>
  );
}
