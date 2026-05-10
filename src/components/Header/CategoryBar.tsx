import { useMemo } from 'react';
import type { Category, Item } from '@/types';

interface CategoryBarProps {
  items: Item[];
  categories: Category[];
  totalSpent: number;
}

export function CategoryBar({ items, categories, totalSpent }: CategoryBarProps) {
  const categoryData = useMemo(() => {
    if (!items || items.length === 0 || totalSpent === 0) return [];

    const categoryMap = new Map<string, { name: string; color: string; spent: number }>();

    items.forEach(item => {
      if (item.status === 'skip') return;
      
      const price = typeof item.price === 'number' ? item.price : 0;
      const itemSpent = item.status === 'bought' ? price * item.qty : 0;
      
      if (itemSpent > 0) {
        const category = categories.find(c => c.id === item.categoryId);
        const categoryName = category?.name || item.categoryId || 'Outros';
        const categoryColor = category?.color || '#8A867C';
        
        const existing = categoryMap.get(item.categoryId) || { name: categoryName, color: categoryColor, spent: 0 };
        existing.spent += itemSpent;
        categoryMap.set(item.categoryId, existing);
      }
    });

    return Array.from(categoryMap.entries())
      .map(([id, data]) => ({
        id,
        name: data.name,
        color: data.color,
        spent: data.spent,
        percentage: (data.spent / totalSpent) * 100,
      }))
      .filter(cat => cat.percentage > 0)
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 3);
  }, [items, categories, totalSpent]);

  if (categoryData.length === 0) return null;

  return (
    <>
      {/* Barra finíssima (estilo fio de cabelo) */}
      <div className="h-1 rounded-full overflow-hidden flex mt-1">
        {categoryData.map((cat) => (
          <div
            key={cat.id}
            className="transition-all duration-300"
            style={{
              width: `${cat.percentage}%`,
              backgroundColor: cat.color,
            }}
          />
        ))}
      </div>
      {/* Legenda extra-small dentro do card */}
      <div className="flex items-center gap-2 mt-1 overflow-hidden">
        {categoryData.map((cat) => (
          <div key={cat.id} className="flex items-center gap-1 shrink-0">
            <div
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: cat.color }}
            />
            <span className="text-[10px] text-muted-foreground font-medium">
              {cat.percentage.toFixed(0)}%
            </span>
          </div>
        ))}
      </div>
    </>
  );
}