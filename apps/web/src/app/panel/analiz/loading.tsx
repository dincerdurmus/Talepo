import styles from "@/components/panel/AnalyticsDashboard.module.css";

export default function AnalizLoading() {
  return (
    <div className={styles.analysis} aria-busy="true">
      <h1>Analiz</h1>
      <div className={styles.period}>Son 30 gün</div>
      <div className={styles.tabs} />
      <div className={styles.content}>
        <div className={styles.stats} role="status">
          <span className="sr-only">Analiz yükleniyor…</span>
          {[0, 1, 2, 3].map((slot) => <div key={slot} className={styles.metric} />)}
        </div>
      </div>
    </div>
  );
}
