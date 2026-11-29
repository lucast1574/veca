"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FormSubmitButton } from "@veca/ui/src/FormSubmitButton";
import { confirmGoogle, galleryRequest } from "../../lib/gallery-account";
import styles from "./account-deletion.module.css";

export function DeleteAccount({ api }: { api: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const username = useRef<HTMLInputElement>(null);
  const passwordChoice = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [deleted, setDeleted] = useState(false);
  const [passwordMode, setPasswordMode] = useState(false);

  useEffect(() => {
    if (passwordMode && dialog.current?.open) username.current?.focus();
  }, [passwordMode]);

  async function remove(proof: () => Promise<unknown>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await galleryRequest(api, "/account/delete", await proof());
      dialog.current?.close();
      setDeleted(true);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "No pudimos eliminar la cuenta. Intenta nuevamente.",
      );
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void remove(async () => ({
      username: data.get("username"),
      password: data.get("password"),
    }));
  }

  if (deleted)
    return (
      <p className={styles.result} role="status">
        Tu cuenta de VECA se eliminó y se cerraron sus sesiones.
      </p>
    );
  return (
    <>
      <button
        type="button"
        className={`${styles.button} ${styles.danger} ${styles.trigger}`}
        onClick={() => {
          setError("");
          setPasswordMode(false);
          dialog.current?.showModal();
          cancel.current?.focus();
        }}
      >
        Eliminar mi cuenta
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="delete-title"
        aria-describedby="delete-description"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <header className={styles.dialogHeader}>
          <h2 id="delete-title">¿Eliminar tu cuenta?</h2>
          <p id="delete-description">
            Se eliminará tu perfil y perderás el acceso a Galería VECA y al
            panel. Esta acción es permanente.
          </p>
        </header>
        {passwordMode ? (
          <form onSubmit={submit} className={styles.form}>
            <label>
              Correo o usuario
              <input
                ref={username}
                name="username"
                autoComplete="username"
                required
                maxLength={180}
              />
            </label>
            <label>
              Contraseña
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                maxLength={256}
              />
            </label>
            <FormSubmitButton
              className={`${styles.button} ${styles.danger}`}
              disabled={busy}
            >
              Eliminar definitivamente
            </FormSubmitButton>
            <button
              type="button"
              className={`${styles.button} ${styles.secondary}`}
              disabled={busy}
              onClick={() => {
                setPasswordMode(false);
                setError("");
                requestAnimationFrame(() => passwordChoice.current?.focus());
              }}
            >
              Usar Google
            </button>
          </form>
        ) : (
          <div className={styles.method}>
            <p>
              Confirma tu identidad con el método que usas para iniciar sesión.
            </p>
            <button
              type="button"
              className={`${styles.button} ${styles.danger}`}
              disabled={busy}
              onClick={() =>
                void remove(async () => ({ idToken: await confirmGoogle(api) }))
              }
            >
              Confirmar con Google y eliminar
            </button>
            <button
              ref={passwordChoice}
              type="button"
              className={`${styles.button} ${styles.secondary}`}
              disabled={busy}
              onClick={() => {
                setPasswordMode(true);
                setError("");
              }}
            >
              Usar correo y contraseña
            </button>
          </div>
        )}
        {busy && <p role="status">Confirmando la eliminación…</p>}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <button
          ref={cancel}
          type="button"
          className={`${styles.button} ${styles.cancel}`}
          disabled={busy}
          onClick={() => dialog.current?.close()}
        >
          Cancelar
        </button>
      </dialog>
    </>
  );
}
