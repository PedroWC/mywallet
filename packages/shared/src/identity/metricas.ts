import type { ProporcaoDto } from './dtos';

/** RN-MET-02: sem denominador não há percentual (`null`, mostrado como "—"), nunca 0%. */
export const percentual = ({ total, de }: Pick<ProporcaoDto, 'total' | 'de'>): number | null =>
  de === 0 ? null : Math.round((total / de) * 100);
