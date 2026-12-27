export const HERO_IMAGE = "/images/hero-feast.jpg";

const CUISINE_IMAGES: Record<string, string> = {
  "South Indian": "/images/cuisine-south-indian.jpg",
  "North Indian": "/images/cuisine-north-indian.jpg",
  Biryani: "/images/cuisine-biryani.jpg",
  Chinese: "/images/cuisine-chinese.jpg",
  "Street Food": "/images/cuisine-street-food.jpg",
  Healthy: "/images/cuisine-healthy.jpg",
  Seafood: "/images/cuisine-seafood.jpg",
  Desserts: "/images/cuisine-desserts.jpg",
};

export function getCuisineImage(cuisine: string): string {
  return CUISINE_IMAGES[cuisine] ?? HERO_IMAGE;
}
