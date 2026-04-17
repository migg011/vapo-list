import { useState } from 'react';
import styles from './AddForm.module.css';

export default function AddForm({ categories, onAdd, onAddCategory }) {
  const [name, setName] = useState('');
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id ?? 'outros');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const result = onAdd(name, selectedCat);
    if (result?.error) {
      setError(result.error);
      return;
    }
    setName('');
    setError('');
  };

  const handleChange = (e) => {
    setName(e.target.value);
    if (error) setError('');
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.label}>Adicionar item</div>
      <div className={styles.inputRow}>
        <input
          className={`${styles.input} ${error ? styles.inputError : ''}`}
          value={name}
          onChange={handleChange}
          placeholder="Ex: arroz, detergente, maçã…"
          aria-label="Nome do item"
          aria-invalid={Boolean(error)}
          maxLength={60}
        />
        <button type="submit" className={styles.addBtn} aria-label="Adicionar item">
          +
        </button>
      </div>

      {error && (
        <div className={styles.errorMsg} role="alert">
          {error}
        </div>
      )}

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
