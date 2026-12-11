import type { StaticImageData } from 'next/image';
import classicBox from '@/assets/gifts/gift-wrap-classic.png';
import luxuryBox from '@/assets/gifts/gift-hamper-luxury.jpg';

export interface GiftOption {
  id: string;
  title: string;
  sub: string;
  price: number;
  image: StaticImageData;
}

export const GIFT_OPTIONS: GiftOption[] = [
  {
    id: 'classic',
    title: 'Classic Gift Wrap',
    sub: 'Kraft paper & satin ribbon',
    price: 25,
    image: classicBox,
  },
  {
    id: 'luxury',
    title: 'Luxury Gift Hamper',
    sub: 'Ideal for 4+ products',
    price: 250,
    image: luxuryBox,
  },
];