import { useState } from 'react';
import styles from './AddForm.module.css';

export default function AddForm({ categories, onAdd, onAddCategory }) {
  const [name, setName] = useState('');
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id ?? 'outros');

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd(name, selectedCat);
    setName('');
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.label}>Adicionar item</div>
      <div className={styles.inputRow}>
        <input
          className={styles.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ex: arroz, detergente, maçã…"
          aria-label="Nome do item"
        />
        <button type="submit" className={styles.addBtn} aria-label="Adicionar item">
          +
        </button>
      </div>

      <div className={styles.chips}>
        {categories.map((c) => (
          <button
            type="button"
            key={c.id}
            className={`${styles.chip} ${selectedCat === c.id ? styles.selected : ''}`}
            onClick={() => setSelectedCat(c.id)}
          >
            {c.name}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.chip} ${styles.newChip}`}
          onClick={onAddCategory}
        >
          + Nova
        </button>
      </div>
    </form>
  );
}
