import type { Metadata } from "next";
import { Icon } from "@veca/ui/src/Icon";
import { SiteFooter } from "../../components/SiteChrome";
import { galleryApi } from "../../lib/gallery-account";
import { DeleteAccount } from "./DeleteAccount";
import styles from "./account-deletion.module.css";

export const metadata: Metadata = {
  title: "Eliminar cuenta de Galería VECA",
  alternates: { canonical: "/eliminar-cuenta/" },
};

export default function AccountDeletion() {
  return (
    <>
      <main id="contenido" className={styles.page}>
        <div className={styles.frame}>
          <header className={styles.header}>
            <a href="/" className={styles.brand}>
              <img
                src="/assets/logo.svg"
                alt="Vidrios VECA, inicio"
                width="72"
                height="47"
              />
            </a>
            <a href="/galeria/" className={styles.back}>
              <Icon name="arrow-right" size={18} />
              Galería VECA
            </a>
          </header>
          <div className={styles.content}>
            <section className={styles.intro} aria-labelledby="account-title">
              <h1 id="account-title">Eliminar cuenta</h1>
              <p>
                Elimina tu cuenta de Galería VECA y del panel. Para confirmar,
                usa el mismo acceso con el que inicias sesión.
              </p>
              <DeleteAccount api={galleryApi} />
            </section>
            <div className={styles.details}>
              <section className={styles.detail} aria-labelledby="data-title">
                <h2 id="data-title">Qué pasa con tus datos</h2>
                <p>
                  Se eliminan tu perfil, tu foto y tus credenciales, y se
                  cierran todas tus sesiones. Conservamos los registros
                  necesarios para la operación de las obras y el cumplimiento de
                  las obligaciones aplicables.
                </p>
                <a href="/privacidad/">Política de privacidad</a>
              </section>
              <section
                className={styles.detail}
                aria-labelledby="support-title"
              >
                <h2 id="support-title">Eliminar solo un dato</h2>
                <p>
                  Si quieres conservar tu cuenta, escríbenos e indica qué dato
                  quieres eliminar. El equipo verificará que la solicitud
                  corresponde a tu cuenta.
                </p>
                <a href="mailto:ventas@veca.com.pe">ventas@veca.com.pe</a>
              </section>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
