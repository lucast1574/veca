import { useState } from "react";
import type { SireBook, SireClosing } from "@veca/content";
import { Button, Notice } from "../../components/ui";
import { useAccountingPermission } from "./AccountingAccess";
import {
  accountingPath,
  accountingPost,
  QueryState,
  useAccountingQuery,
} from "./accounting-shared";

const statusText: Record<SireClosing["status"], string> = {
  proposal: "Propuesta disponible",
  pending: "Pendiente de confirmación de SUNAT",
  preliminary: "Preliminar registrado",
  generated: "Registro generado",
  unavailable: "Cierre desde VECA no disponible",
};
type Preparation = "sending" | "unconfirmed" | SireClosing;

export function SireClosingActions({
  month,
  book,
}: {
  month: string;
  book: SireBook;
}) {
  const path = `${accountingPath}/period/${month}/sire/${book}/closing`;
  const query = useAccountingQuery<SireClosing>(path);
  const canIssue = useAccountingPermission("accounting_issue");
  const [confirmed, setConfirmed] = useState(false);
  const [noNonDomiciledOperations, setNoNonDomiciledOperations] =
    useState(false);
  const [preparation, setPreparation] = useState<Preparation>();
  const status =
    typeof preparation === "object" ? preparation.status : query.data?.status;
  const sending = preparation === "sending";
  const unconfirmed = preparation === "unconfirmed";
  const isPurchase = book === "purchases";
  const ready = confirmed && (!isPurchase || noNonDomiciledOperations);
  const showConfirmation =
    status === "proposal" && canIssue && !query.error && !unconfirmed;

  function refresh() {
    setPreparation(undefined);
    setConfirmed(false);
    setNoNonDomiciledOperations(false);
    query.refresh();
  }

  async function prepare() {
    if (!ready || !showConfirmation || sending || query.loading) return;
    setPreparation("sending");
    setConfirmed(false);
    setNoNonDomiciledOperations(false);
    try {
      setPreparation(
        await accountingPost<SireClosing>(path, {
          confirm: true,
          ...(isPurchase && { noNonDomiciledOperations: true }),
        }),
      );
    } catch {
      setPreparation("unconfirmed");
    }
  }

  return (
    <section
      className="sire-closing-actions"
      aria-label="Estado y preparación en SUNAT"
    >
      <div className="sire-closing-status">
        <div>
          <strong>Estado en SUNAT</strong>
          {status && <p aria-live="polite">{statusText[status]}</p>}
          {status === "preliminary" && (
            <p>Continúa en SOL para generar el registro definitivo.</p>
          )}
          {status === "generated" && (
            <p>Recupera la constancia en tu Buzón SOL.</p>
          )}
          {status === "unavailable" && (
            <p>Puedes continuar en SOL con los pasos de abajo.</p>
          )}
        </div>
        {status && !query.error && (
          <Button
            type="button"
            variant="ghost"
            onClick={refresh}
            disabled={sending || query.loading}
          >
            Consultar estado
          </Button>
        )}
      </div>
      <QueryState {...query} refresh={refresh} />
      {unconfirmed && (
        <Notice error>
          Consulta el estado para saber si SUNAT recibió la solicitud.
        </Notice>
      )}
      {showConfirmation && (
        <div className="sire-closing-confirmation">
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              disabled={sending || query.loading}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              Revisé la propuesta del período {month} y autorizo enviar el
              preliminar con la propuesta actual de SUNAT, tal como está.
            </span>
          </label>
          {isPurchase && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={noNonDomiciledOperations}
                  disabled={sending || query.loading}
                  onChange={(event) =>
                    setNoNonDomiciledOperations(event.target.checked)
                  }
                />
                <span>
                  No tengo compras a proveedores no domiciliados para este
                  período.
                </span>
              </label>
              <p>Si tienes compras de ese tipo, completa el registro en SOL.</p>
            </>
          )}
          <Button
            type="button"
            onClick={() => void prepare()}
            disabled={!ready || sending || query.loading}
          >
            {sending ? "Enviando preliminar…" : "Enviar preliminar a SUNAT"}
          </Button>
        </div>
      )}
    </section>
  );
}
