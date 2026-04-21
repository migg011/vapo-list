import { useState } from 'react';
import styles from './AddForm.module.css';

export default function AddForm({ categories, onAdd, onAddCategory }) {
  const [name, setName] = useState('');
  const [selectedCat, setSelectedCat] = useState(categories[0]?.id ?? 'outros');
  const [error, setError] = useState('');

  const sanitizeInput = (input) => {
    if (typeof input !== 'string') return '';
    let sanitized = input.trim();
    // Remove HTML tags
    sanitized = sanitized.replace(/<[^>]*>/g, '');
    // Remove ASCII control characters (0-31 and 127) which can cause issues in forms
    // Using individual character replacements to avoid eslint no-control-regex rule
    for (let i = 0; i <= 31; i++) {
      const char = String.fromCharCode(i);
      sanitized = sanitized.replace(new RegExp(char, 'g'), '');
    }
    // Remove delete character (127)
    sanitized = sanitized.replace(/\x7F/g, '');
    // Limit length to 100 characters
    if (sanitized.length > 100) {
      sanitized = sanitized.substring(0, 100);
    }
    return sanitized;
  };

  const submit = (e) => {
    e.preventDefault();
    const sanitizedName = sanitizeInput(name);
    if (sanitizedName === '') {
      setError('Nome do item não pode estar vazio');
      return;
    }
    const result = onAdd(sanitizedName, selectedCat);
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
            maxLength={100}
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