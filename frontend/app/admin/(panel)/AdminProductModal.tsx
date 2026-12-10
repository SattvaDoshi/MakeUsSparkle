"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api";

type GenderValue = "men" | "women" | "kids" | "unisex";
type GenderRef = { _id?: string; name?: string; slug?: string } | string;
type TaxonomyItem = {
	_id: string;
	name?: string;
	title?: string;
	slug?: string;
	gender?: GenderRef;
	category?: { _id: string; gender?: GenderRef } | string;
};

type Color = { name: string; hex: string; existingImage?: string; existingImagePublicId?: string; imageFile?: File | null };
type Variant = {
	variantIndex: number;
	color: string;
	size: string;
	price?: number | string;
	salePrice?: number | string;
	stock: number;
	existingImage?: string;
	existingImagePublicId?: string;
	imageFile?: File;
	bandName?: string;
	bandExistingImage?: string;
	bandExistingImagePublicId?: string;
	bandImageFile?: File | null;
	removeBandImage?: boolean;
};

type AdminProductModalProps = {
	mode: "create" | "edit";
	initialData?: any;
	onClose: () => void;
	onSuccess: (message: string) => void;
};

const VALID_GENDERS: GenderValue[] = ["women", "men", "kids", "unisex"];
const FALLBACK_GENDERS: TaxonomyItem[] = [
	{ _id: "women", name: "Women", slug: "women" },
	{ _id: "men", name: "Men", slug: "men" },
	{ _id: "kids", name: "Kids", slug: "kids" },
	{ _id: "unisex", name: "Unisex", slug: "unisex" },
];

const slugify = (value = "") =>
	value
		.toLowerCase()
		.trim()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/(^-|-$)/g, "");

const getGenderSlug = (gender: GenderRef | undefined): GenderValue | "" => {
	const raw = typeof gender === "string" ? gender : gender?.slug || gender?.name || "";
	const slug = slugify(raw);
	return VALID_GENDERS.includes(slug as GenderValue) ? (slug as GenderValue) : "";
};

const getGenderLabel = (gender: TaxonomyItem) => gender.name || gender.title || gender.slug || gender._id;

const getTaxonomyGender = (item: TaxonomyItem): GenderRef | undefined => item.gender;

const matchesGender = (itemGender: GenderRef | undefined, selected: TaxonomyItem | undefined, selectedSlug: string) => {
	if (!selectedSlug) return false;
	if (!itemGender) return selectedSlug === "unisex";
	const rawId = typeof itemGender === "string" ? itemGender : itemGender?._id || "";
	const rawSlug = getGenderSlug(itemGender);
	
	if (selectedSlug === "unisex") {
		return rawSlug === "unisex" || rawSlug === "men" || rawSlug === "women" || rawId === selected?._id || rawId === selected?.slug;
	}
	
	return rawSlug === selectedSlug || rawId === selected?._id || rawId === selected?.slug;
};

const toPlainText = (value = "") =>
	value
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/\r\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n");

export default function AdminProductModal({ mode, initialData, onClose, onSuccess }: AdminProductModalProps) {
	const [step, setStep] = useState(1);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const productId = initialData?._id || initialData?.id || "";

	const [categories, setCategories] = useState<TaxonomyItem[]>([]);
	const [subCategories, setSubCategories] = useState<TaxonomyItem[]>([]);
	const [styles, setStyles] = useState<TaxonomyItem[]>([]);
	const [genders, setGenders] = useState<TaxonomyItem[]>([]);
	const [allTags, setAllTags] = useState<string[]>([]);
	const [newTagInput, setNewTagInput] = useState("");
	const [newSeoTagInput, setNewSeoTagInput] = useState("");

	// Main form state
	const [form, setForm] = useState({
		title: initialData?.title || "",
		categories: (initialData?.categories?.length
			? initialData.categories.map((c: any) => c._id || c)
			: (initialData?.category ? [initialData?.category?._id || initialData?.category] : [])) as string[],
		subCategories: (initialData?.subCategories?.length
			? initialData.subCategories.map((sc: any) => sc._id || sc)
			: (initialData?.subCategory ? [initialData?.subCategory?._id || initialData?.subCategory] : [])) as string[],
		styles: initialData?.styles?.map((s: any) => s._id || s) || (initialData?.style ? [initialData?.style?._id || initialData?.style] : []),
		gender: getGenderSlug(initialData?.gender),
		price: initialData?.price?.toString() || "",
		costPrice: initialData?.costPrice?.toString() || "",
		discountedPrice: initialData?.discountedPrice?.toString() || "",
		discountTag: initialData?.discountTag || "",
		productLabel: initialData?.productLabel || "",
		displayOrder: initialData?.displayOrder?.toString() || "0",
		allowCustomization: Boolean(initialData?.allowCustomization),
		maxCustomImages: initialData?.maxCustomImages?.toString() || "1",
		customImageLabels: initialData?.customImageLabels?.join(", ") || "",
		maxQuantity: initialData?.maxQuantity?.toString() || "10",
		numberOfProducts: initialData?.numberOfProducts?.toString() || "1",
		stock: initialData?.stock?.toString() || "",
		description: initialData?.description || "",
		about: toPlainText(initialData?.about || ""),
		tags: initialData?.tags || [],
		seoTags: initialData?.seoTags || [],
		mainImage: initialData?.mainImage || null,
		galleryImages: initialData?.images || [],
		totalCharms: initialData?.totalCharms?.toString() || "0",
		perCharmPrice: initialData?.perCharmPrice?.toString() || "0",
		sizeChartImage: initialData?.sizeChartImage || null,
		sizeChartSteps: initialData?.sizeChartSteps || "",
		giftBoxEnabled: initialData?.giftBox?.enabled ?? true,
		giftBoxHeading: initialData?.giftBox?.heading || "Premium Gift Box",
		giftBoxDescription: initialData?.giftBox?.description || "Rigid magnetic-close box · satin ribbon · message card",
		giftBoxPrice: initialData?.giftBox?.price?.toString() || "50",
		giftBoxImage: initialData?.giftBox?.image || null,
		paymentMode: (initialData as any)?.paymentMode || 'cod_allowed',
		crossProducts: (initialData?.crossProducts || []).map((p: any) => (typeof p === 'object' && p ? p._id || p.id : p)).filter(Boolean) as string[],
	});

	type CharmStock = { charmNumber: number; stock: number };

	// Charm stock per charm number (e.g. [{ charmNumber: 1, stock: 10 }, ...])
	const [charmStocks, setCharmStocks] = useState<CharmStock[]>(() => {
		if (Array.isArray(initialData?.charmStocks) && initialData.charmStocks.length > 0) {
			return initialData.charmStocks;
		}
		const total = parseInt(initialData?.totalCharms || "0", 10);
		if (total > 0) {
			return Array.from({ length: total }, (_, i) => ({
				charmNumber: i + 1,
				stock: typeof initialData?.stock === "number" ? initialData.stock : 0,
			}));
		}
		return [];
	});
	const [bulkStockInput, setBulkStockInput] = useState("");

	// Charm piece-count pricing (e.g. [{count:3,price:50},{count:5,price:80}])
	const [charmPiecePricing, setCharmPiecePricing] = useState<{ count: number; price: number }[]>(() => {
		// Migrate from old charmPieceOptions + perCharmPrice if needed
		if (Array.isArray(initialData?.charmPiecePricing) && initialData.charmPiecePricing.length > 0) {
			return initialData.charmPiecePricing;
		}
		// Legacy migration: if old charmPieceOptions exist, seed with 0 price
		if (Array.isArray(initialData?.charmPieceOptions) && initialData.charmPieceOptions.length > 0) {
			return initialData.charmPieceOptions.map((n: number) => ({ count: n, price: 0 }));
		}
		return [];
	});
	const [newPieceCount, setNewPieceCount] = useState("");
	const [newPiecePrice, setNewPiecePrice] = useState("");

	// Volume discounts
	const [volumeDiscounts, setVolumeDiscounts] = useState<{ quantity: number; discountPercentage: number }[]>(
		Array.isArray(initialData?.volumeDiscounts) ? initialData.volumeDiscounts : []
	);

	// Quantity Variants
	const [quantityVariants, setQuantityVariants] = useState<{ label: string; quantity: number; price: number }[]>(
		Array.isArray(initialData?.quantityVariants) ? initialData.quantityVariants : []
	);

	// Colors management
	const [colors, setColors] = useState<Color[]>(initialData?.colors || []);
	const [newColor, setNewColor] = useState<Color>({ name: "", hex: "#000000", imageFile: null });

	// Sizes management
	const [sizes, setSizes] = useState<string[]>(initialData?.sizes || []);
	const [newSize, setNewSize] = useState("");

	// Variants management
	const [variants, setVariants] = useState<Variant[]>(() => {
		if (initialData?.variants && Array.isArray(initialData.variants)) {
			return initialData.variants.map((v: any, idx: number) => ({
				variantIndex: idx,
				color: v.color || "",
				size: v.size || "",
				price: v.price !== undefined && v.price !== null ? v.price : "",
				salePrice: v.salePrice !== undefined && v.salePrice !== null ? v.salePrice : "",
				stock: v.stock || 0,
				existingImage: v.image,
				existingImagePublicId: v.imagePublicId,
				bandName: v.bandName || "",
				bandExistingImage: v.bandImage || v.bandExistingImage || (v.band?.image) || undefined,
				bandExistingImagePublicId: v.bandImagePublicId || v.bandExistingImagePublicId || undefined,
			}));
		}
		return [];
	});
	const [variantImageFile, setVariantImageFile] = useState<Record<number, File>>({});

	// Image file states
	const [mainImageFile, setMainImageFile] = useState<File | null>(null);

	type ProductGalleryItem = {
		id: string;
		type: "existing" | "new";
		url?: string;
		file?: File;
		preview: string;
	};

	const [galleryItems, setGalleryItems] = useState<ProductGalleryItem[]>(() => {
		return (initialData?.images || []).map((url: string, i: number) => ({
			id: `existing-${i}-${Math.random().toString(36).substring(2, 7)}`,
			type: "existing" as const,
			url,
			preview: url,
		}));
	});

	// "Worn by customers" photos (shown on the product page only when at least one is added)
	type WornItem = { id: string; type: "existing" | "new"; url?: string; file?: File; preview: string; caption: string };
	const [wornItems, setWornItems] = useState<WornItem[]>(() =>
		((initialData?.wornPhotos || []) as Array<{ url: string; caption?: string }>).map((w, i) => ({
			id: `worn-existing-${i}-${Math.random().toString(36).substring(2, 7)}`,
			type: "existing" as const,
			url: w.url,
			preview: w.url,
			caption: w.caption || "",
		}))
	);

	const [dragIdx, setDragIdx] = useState<number | null>(null);
	const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

	const handleDragStart = (idx: number) => {
		setDragIdx(idx);
	};

	const handleDragOver = (e: React.DragEvent, idx: number) => {
		e.preventDefault();
		if (dragOverIdx !== idx) setDragOverIdx(idx);
	};

	const handleDrop = (idx: number) => {
		if (dragIdx === null || dragIdx === idx) {
			setDragIdx(null);
			setDragOverIdx(null);
			return;
		}
		setGalleryItems((prev) => {
			const items = [...prev];
			const [dragged] = items.splice(dragIdx, 1);
			items.splice(idx, 0, dragged);
			return items;
		});
		setDragIdx(null);
		setDragOverIdx(null);
	};

	const handleTouchMove = (e: React.TouchEvent) => {
		if (dragIdx === null) return;
		const touch = e.touches[0];
		const element = document.elementFromPoint(touch.clientX, touch.clientY);
		if (element) {
			const parent = element.closest("[data-index]");
			if (parent) {
				const overIdx = parseInt(parent.getAttribute("data-index") || "", 10);
				if (!isNaN(overIdx) && dragOverIdx !== overIdx) {
					setDragOverIdx(overIdx);
				}
			}
		}
	};

	const handleTouchEnd = () => {
		if (dragIdx !== null && dragOverIdx !== null && dragIdx !== dragOverIdx) {
			setGalleryItems((prev) => {
				const items = [...prev];
				const [dragged] = items.splice(dragIdx, 1);
				items.splice(dragOverIdx, 0, dragged);
				return items;
			});
		}
		setDragIdx(null);
		setDragOverIdx(null);
	};

	const [sizeChartImageFile, setSizeChartImageFile] = useState<File | null>(null);
	const [giftBoxImageFile, setGiftBoxImageFile] = useState<File | null>(null);

	// Cross sell / Complete the look products state
	const [availableProducts, setAvailableProducts] = useState<Array<{ _id: string; title: string; price?: number; mainImage?: string; category?: any }>>([]);
	const [crossSearchQuery, setCrossSearchQuery] = useState("");

	// Fetch taxonomy data and catalog products for cross-sell selector
	useEffect(() => {
		const fetchTaxonomy = async () => {
			try {
				const [cats, subs, stys, tRes, gendersResp, prodsResp] = await Promise.all([
					apiRequest<{ success: boolean; categories: TaxonomyItem[] }>("/categories"),
					apiRequest<{ success: boolean; subcategories: TaxonomyItem[] }>("/subcategories"),
					apiRequest<{ success: boolean; styles: TaxonomyItem[] }>("/styles"),
					apiRequest<{ success: boolean; tags: string[] }>("/products/tags"),
					apiRequest<{ success: boolean; genders: TaxonomyItem[] }>("/genders"),
					apiRequest<{ success: boolean; products: any[] }>("/admin/products?limit=500").catch(() => ({ success: false, products: [] })),
				]);
				setCategories(cats.categories || []);
				setSubCategories(subs.subcategories || []);
				setStyles(stys.styles || []);
				setAllTags(tRes.tags || []);
				setGenders(gendersResp.genders || []);
				if (prodsResp?.products) {
					setAvailableProducts(prodsResp.products);
				}
			} catch (err) {
				console.error("Failed to load taxonomy", err);
			}
		};
		void fetchTaxonomy();
	}, []);

	const genderOptions = useMemo(() => {
		const bySlug = new Map<string, TaxonomyItem>();
		[...genders, ...FALLBACK_GENDERS].forEach((gender) => {
			const slug = getGenderSlug(gender);
			if (slug && !bySlug.has(slug)) {
				bySlug.set(slug, { ...gender, slug });
			}
		});
		return Array.from(bySlug.values());
	}, [genders]);

	const selectedGender = genderOptions.find((gender) => getGenderSlug(gender) === form.gender);

	// Detect if selected category or subcategory is a charm/keychain selectable-item category
	const CHARM_KEYCHAIN_CATEGORY_NAMES = useMemo(() => new Set([
		"custom charms", "custom charm", "keychains", "keychain", "key chain", "charms", "charm", "charm jewellery", "custom charm jewellery",
	]), []);

	const isCharmOrKeychain = useMemo(() => {
		if (!form.categories.length && !form.subCategories.length) return false;
		const selectedCats = categories.filter(c => form.categories.includes(c._id));
		const selectedSubCats = subCategories.filter(s => form.subCategories.includes(s._id));
		const allTargets = [...selectedCats, ...selectedSubCats];

		return allTargets.some((item) => {
			const name = (item.name || item.title || "").toLowerCase().trim();
			const slug = (item.slug || "").toLowerCase().trim();
			return (
				name.includes("charm") ||
				name.includes("keychain") ||
				slug.includes("charm") ||
				slug.includes("keychain") ||
				CHARM_KEYCHAIN_CATEGORY_NAMES.has(name) ||
				CHARM_KEYCHAIN_CATEGORY_NAMES.has(slug)
			);
		});
	}, [form.categories, form.subCategories, categories, subCategories, CHARM_KEYCHAIN_CATEGORY_NAMES]);

	const handleTotalCharmsChange = (val: string) => {
		setForm(f => ({ ...f, totalCharms: val }));
		const total = parseInt(val, 10);
		if (!Number.isFinite(total) || total <= 0) {
			setCharmStocks([]);
			return;
		}
		setCharmStocks(prev => {
			const existingMap = new Map(prev.map(s => [s.charmNumber, s.stock]));
			return Array.from({ length: total }, (_, i) => {
				const charmNum = i + 1;
				return {
					charmNumber: charmNum,
					stock: existingMap.has(charmNum) ? existingMap.get(charmNum)! : 0,
				};
			});
		});
	};

	const updateCharmStock = (charmNumber: number, stockVal: number) => {
		setCharmStocks(prev =>
			prev.map(s => s.charmNumber === charmNumber ? { ...s, stock: Math.max(0, stockVal) } : s)
		);
	};

	const applyBulkStock = () => {
		const val = parseInt(bulkStockInput, 10);
		if (!Number.isFinite(val) || val < 0) return;
		setCharmStocks(prev => prev.map(s => ({ ...s, stock: val })));
	};

	const addPieceOption = () => {
		const n = parseInt(newPieceCount, 10);
		const p = parseFloat(newPiecePrice);
		if (!Number.isFinite(n) || n <= 0) return;
		if (charmPiecePricing.some(x => x.count === n)) return;
		setCharmPiecePricing(prev => [...prev, { count: n, price: Number.isFinite(p) ? p : 0 }].sort((a, b) => a.count - b.count));
		setNewPieceCount("");
		setNewPiecePrice("");
	};

	const removePieceOption = (count: number) => {
		setCharmPiecePricing(prev => prev.filter(x => x.count !== count));
	};

	const filteredCategories = categories.filter((category) =>
		matchesGender(getTaxonomyGender(category), selectedGender, form.gender)
	);

	const filteredStyles = styles.filter((style) =>
		matchesGender(getTaxonomyGender(style), selectedGender, form.gender)
	);

	const filteredSubCategories = subCategories.filter((sc) => {
		if (!form.categories.length) return false;
		const catId = typeof sc.category === "object" ? sc.category?._id : sc.category;
		return Boolean(catId && form.categories.includes(catId));
	});

	// Color management
	const addColor = () => {
		if (!newColor.name.trim()) return;
		setColors((prev) => [...prev, { name: newColor.name, hex: newColor.hex, imageFile: newColor.imageFile }]);
		setNewColor({ name: "", hex: "#000000", imageFile: null });
	};

	const removeColor = (index: number) => {
		setColors((prev) => prev.filter((_, i) => i !== index));
	};

	// Size management
	const addSize = () => {
		if (!newSize.trim() || sizes.includes(newSize.trim())) return;
		setSizes((prev) => [...prev, newSize.trim()]);
		setNewSize("");
	};

	const removeSize = (index: number) => {
		setSizes((prev) => prev.filter((_, i) => i !== index));
	};

	// Variant management
	const addVariant = () => {
		const newIndex = Math.max(...variants.map((v) => v.variantIndex), -1) + 1;
		setVariants((prev) => [
			...prev,
			{ variantIndex: newIndex, color: "", size: "", price: "", salePrice: "", stock: 0, bandName: "", bandImageFile: null },
		]);
	};

	const updateVariant = (index: number, field: string, value: any) => {
		setVariants((prev) =>
			prev.map((v, i) =>
				i === index ? { ...v, [field]: value } : v
			)
		);
	};

	const removeVariant = (index: number) => {
		setVariants((prev) => prev.filter((_, i) => i !== index));
		const variant = variants[index];
		if (variantImageFile[variant.variantIndex]) {
			const newFiles = { ...variantImageFile };
			delete newFiles[variant.variantIndex];
			setVariantImageFile(newFiles);
		}
	};

	// Tag management
	const addTag = (tag: string) => {
		const trimmed = tag.trim();
		if (!trimmed || form.tags.includes(trimmed)) return;
		setForm((prev) => ({ ...prev, tags: [...prev.tags, trimmed] }));
		if (!allTags.includes(trimmed)) setAllTags((prev) => [...prev, trimmed]);
		setNewTagInput("");
	};

	const removeTag = (tag: string) => {
		setForm((prev) => ({ ...prev, tags: prev.tags.filter((t: string) => t !== tag) }));
	};

	const addSeoTag = (tag: string) => {
		const trimmed = tag.trim();
		if (!trimmed || form.seoTags.includes(trimmed)) return;
		setForm((prev) => ({ ...prev, seoTags: [...prev.seoTags, trimmed] }));
		setNewSeoTagInput("");
	};

	const removeSeoTag = (tag: string) => {
		setForm((prev) => ({ ...prev, seoTags: prev.seoTags.filter((t: string) => t !== tag) }));
	};

	// Form submission
	const handleSubmit = async (e: FormEvent) => {
		e.preventDefault();
		setError(null);
		setLoading(true);

		try {
			const formData = new FormData();
			formData.append("title", form.title);
			formData.append("description", toPlainText(form.description));
			formData.append("about", toPlainText(form.about));
			formData.append("price", String(form.price));
			if (form.costPrice) formData.append("costPrice", String(form.costPrice));
			if (form.discountedPrice) formData.append("discountedPrice", String(form.discountedPrice));
			if (form.discountTag) formData.append("discountTag", form.discountTag);
			if (form.productLabel) formData.append("productLabel", form.productLabel);
			formData.append("displayOrder", String(form.displayOrder || 0));
			formData.append("allowCustomization", String(form.allowCustomization));
			if (form.allowCustomization) {
				formData.append("maxCustomImages", String(form.maxCustomImages));
				if (form.customImageLabels.trim()) {
					form.customImageLabels.split(",").map((l: string) => l.trim()).filter(Boolean).forEach((label: string) => formData.append("customImageLabels", label));
				}
			}
			formData.append("maxQuantity", String(form.maxQuantity));
			formData.append("volumeDiscounts", JSON.stringify(volumeDiscounts));
			formData.append("quantityVariants", JSON.stringify(quantityVariants));
			formData.append("numberOfProducts", String(form.numberOfProducts));
			// New charm piece pricing (count + flat price per option)
			formData.append("charmPiecePricing", JSON.stringify(charmPiecePricing));
			// Keep legacy fields for backward compat
			formData.append("charmPieceOptions", JSON.stringify(charmPiecePricing.map(x => x.count)));
			formData.append("totalCharms", String(form.totalCharms || "0"));
			formData.append("charmStocks", JSON.stringify(charmStocks));
			formData.append("perCharmPrice", String(charmPiecePricing[0]?.price || "0"));
			formData.append("stock", String(form.stock));
			formData.append("sizeChartSteps", form.sizeChartSteps);
			if (form.gender) formData.append("gender", form.gender);

			formData.append("categories", JSON.stringify(form.categories));
			if (form.categories[0]) formData.append("category", form.categories[0]);
			formData.append("subCategories", JSON.stringify(form.subCategories));
			if (form.subCategories[0]) formData.append("subCategory", form.subCategories[0]);
			if (form.styles.length > 0) formData.append("styles", JSON.stringify(form.styles));

			form.tags.forEach((t: string) => formData.append("tags", t));
			form.seoTags.forEach((t: string) => formData.append("seoTags", t));

			// Colors & Sizes
			if (colors.length > 0) {
				const processedColors = colors.map((c) => ({
					name: c.name,
					hex: c.hex,
					existingImage: c.existingImage,
					existingImagePublicId: c.existingImagePublicId,
				}));
				formData.append("colors", JSON.stringify(processedColors));
				colors.forEach((c, idx) => {
					if (c.imageFile) {
						formData.append(`colorImage_${idx}`, c.imageFile);
					}
				});
			}
			formData.append("sizes", JSON.stringify(sizes || []));

			// Variants
			const processedVariants = variants.map((v) => ({
				color: v.color,
				size: sizes.length > 0 ? (v.size || "") : "",
				price: v.price,
				salePrice: v.salePrice,
				stock: v.stock,
				existingImage: v.existingImage,
				existingImagePublicId: v.existingImagePublicId,
				variantIndex: v.variantIndex,
				bandName: v.bandName || undefined,
				bandExistingImage: v.bandExistingImage || undefined,
				bandExistingImagePublicId: v.bandExistingImagePublicId || undefined,
				removeBandImage: Boolean(v.removeBandImage),
			}));
			if (processedVariants.length > 0) {
				formData.append("variants", JSON.stringify(processedVariants));
			}
			// Band images per variant
			variants.forEach((v) => {
				if (v.bandImageFile) {
					formData.append(`variantBandImage_${v.variantIndex}`, v.bandImageFile);
				}
			});

			// Images
			if (mainImageFile) {
				formData.append("mainImage", mainImageFile);
			} else if (form.mainImage === null && mode === "edit") {
				// Explicitly cleared
				formData.append("mainImage", "");
			}
			let newFileIdx = 0;
			const orderSpec: Array<{ type: "existing" | "new"; url?: string; index?: number }> = [];
			(galleryItems || []).forEach(item => {
				if (item.type === "existing" && item.url) {
					orderSpec.push({ type: "existing", url: item.url });
					formData.append("existingImages", item.url);
				} else if (item.type === "new" && item.file) {
					const idx = newFileIdx++;
					orderSpec.push({ type: "new", index: idx });
					formData.append("images", item.file);
				}
			});
			formData.append("galleryOrder", JSON.stringify(orderSpec));

			let wornNew = 0;
			const wornSpec = wornItems.flatMap<{ type: string; url?: string; index?: number; caption: string }>((w) => {
				if (w.type === "existing" && w.url) return [{ type: "existing", url: w.url, caption: w.caption }];
				if (w.type === "new" && w.file) { formData.append("wornImages", w.file); return [{ type: "new", index: wornNew++, caption: w.caption }]; }
				return [];
			});
			formData.append("wornOrder", JSON.stringify(wornSpec));

			if (sizeChartImageFile) {
				formData.append("sizeChartImage", sizeChartImageFile);
			} else if (form.sizeChartImage === null && mode === "edit") {
				formData.append("sizeChartImage", "");
			}

			// Variant images
			Object.entries(variantImageFile).forEach(([varIndex, file]) => {
				formData.append(`variantImage_${varIndex}`, file);
			});

			// Gift Box
			formData.append("giftBoxEnabled", String(form.giftBoxEnabled));
			formData.append("giftBoxHeading", form.giftBoxHeading);
			formData.append("giftBoxDescription", form.giftBoxDescription);
			formData.append("giftBoxPrice", form.giftBoxPrice);
			
			// Payment Mode
			formData.append("paymentMode", form.paymentMode);

			// Cross Products (Complete the look)
			formData.append("crossProducts", JSON.stringify(form.crossProducts));
			
			if (giftBoxImageFile) {
				formData.append("giftBoxImage", giftBoxImageFile);
			} else if (form.giftBoxImage === null && mode === "edit") {
				formData.append("giftBoxImage", "");
			}

			if (mode === "edit" && productId) {
				await apiRequest(`/admin/products/${productId}`, {
					method: "PUT",
					body: formData,
				});
				onSuccess("Product updated successfully");
			} else {
				await apiRequest("/admin/products", {
					method: "POST",
					body: formData,
				});
				onSuccess("Product created successfully");
			}
			onClose();
		} catch (err) {
			setError(err instanceof Error ? err.message : "Request failed");
		} finally {
			setLoading(false);
		}
	};

	const steps = ["Basic Info", "Pricing", "Colors & Sizes", "Variants", "Media & Gift Box", "Complete the Look"];

	return (
		<div
			className="admin-modal-backdrop"
			onClick={onClose}
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				padding: "2rem 1rem",
				background: "rgba(26, 31, 15, 0.6)",
				backdropFilter: "blur(4px)",
			}}
		>
			<div
				className="admin-modal"
				style={{
					maxWidth: "800px",
					width: "100%",
					maxHeight: "90vh",
					display: "flex",
					flexDirection: "column",
					padding: 0,
					overflow: "hidden",
					backgroundColor: "#fafaf7",
					borderRadius: "12px",
					boxShadow: "0 24px 48px rgba(0,0,0,0.15)",
				}}
				onClick={(event) => event.stopPropagation()}
			>
				{/* Header */}
				<div
					style={{
						padding: "1.5rem",
						borderBottom: "1px solid rgba(74, 92, 34, 0.1)",
						display: "flex",
						alignItems: "center",
						justifyContent: "space-between",
						backgroundColor: "#fff",
					}}
				>
					<div>
						<h3
							style={{
								margin: 0,
								fontFamily: "var(--font-heading)",
								fontSize: "1.4rem",
								color: "#1a1f0f",
							}}
						>
							{mode === "edit" ? "Edit Product" : "Add New Product"}
						</h3>
						<p style={{ margin: "0.2rem 0 0", fontSize: "0.85rem", color: "#6b6b60" }}>
							Step {step} of {steps.length} • {steps[step - 1]}
						</p>
					</div>
					<button
						className="admin-btn admin-btn-muted"
						type="button"
						onClick={onClose}
						style={{
							background: "transparent",
							color: "#6b6b60",
							border: "1px solid currentColor",
							padding: "0.4rem 1rem",
						}}
					>
						Close
					</button>
				</div>

				{/* Content area: Scrollable */}
				<div style={{ padding: "1.5rem", overflowY: "auto", flex: 1 }}>
					{error && (
						<div
							style={{
								padding: "0.8rem",
								background: "#ffebee",
								color: "#c62828",
								borderRadius: "6px",
								marginBottom: "1.5rem",
								fontSize: "0.9rem",
							}}
						>
							{error}
						</div>
					)}

					<form
						id="product-form"
						onSubmit={(e) => {
							e.preventDefault();
							if (step === steps.length) {
								handleSubmit(e);
							} else {
								setStep(step + 1);
							}
						}}
					>
						{/* Step 1: Basic Info */}
						{step === 1 && (
							<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.2rem" }}>
								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Product Title *
									</label>
									<input
										placeholder="Enter product title..."
										value={form.title}
										onChange={(e) => setForm({ ...form, title: e.target.value })}
										required
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Product Label (e.g. Best Seller)
									</label>
									<input
										placeholder="e.g. Best Seller, New Arrival"
										value={form.productLabel}
										onChange={(e) => setForm({ ...form, productLabel: e.target.value })}
										list="label-options"
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
									<datalist id="label-options">
										<option value="Best Seller" />
										<option value="New Arrival" />
										<option value="Limited Edition" />
										<option value="Trending" />
									</datalist>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Display Order
									</label>
									<input
										type="number"
										placeholder="0"
										value={form.displayOrder}
										onChange={(e) => setForm({ ...form, displayOrder: e.target.value })}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
									<span style={{ fontSize: "0.75rem", color: "#6b6b60" }}>
										Higher number = appears first (e.g. 10 shows before 0)
									</span>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Gender Focus
									</label>
									<select
										value={form.gender}
										onChange={(e) =>
											setForm({
												...form,
												gender: e.target.value as GenderValue | "",
												categories: [],
												subCategories: [],
												styles: [],
											})
										}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											background: "#fff",
										}}
									>
										<option value="">Select Gender...</option>
										{genderOptions.map((g) => (
											<option key={g._id} value={getGenderSlug(g)}>
												{getGenderLabel(g)}
											</option>
										))}
									</select>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Categories (Multi-select)
									</label>
									<div
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											background: "#fff",
											maxHeight: "150px",
											overflowY: "auto",
											opacity: !form.gender ? 0.6 : 1,
											pointerEvents: !form.gender ? "none" : "auto",
										}}
									>
										{!form.gender && (
											<span style={{ color: "#6b6b60" }}>Select gender first</span>
										)}
										{form.gender && filteredCategories.map((c) => {
											const catGender = getGenderSlug(getTaxonomyGender(c));
											const genderTag = catGender ? ` (${catGender.charAt(0).toUpperCase() + catGender.slice(1)})` : "";
											return (
												<label key={c._id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.4rem", cursor: "pointer" }}>
													<input
														type="checkbox"
														checked={form.categories.includes(c._id)}
														onChange={(e) => {
															const newCategories = e.target.checked
																? [...form.categories, c._id]
																: form.categories.filter((id: string) => id !== c._id);
															const validSubIds = new Set(
																subCategories
																	.filter((sc) => {
																		const cId = typeof sc.category === "object" ? sc.category?._id : sc.category;
																		return Boolean(cId && newCategories.includes(cId));
																	})
																	.map((sc) => sc._id)
															);
															setForm({
																...form,
																categories: newCategories,
																subCategories: form.subCategories.filter((id: string) => validSubIds.has(id)),
															});
														}}
													/>
													<span style={{ fontSize: "0.9rem" }}>{c.name || c.title}{genderTag}</span>
												</label>
											);
										})}
									</div>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Sub Categories (Multi-select)
									</label>
									<div
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											background: "#fff",
											maxHeight: "150px",
											overflowY: "auto",
											opacity: !form.categories.length ? 0.6 : 1,
											pointerEvents: !form.categories.length ? "none" : "auto",
										}}
									>
										{!form.categories.length && (
											<span style={{ color: "#6b6b60" }}>Select category first</span>
										)}
										{form.categories.length > 0 && filteredSubCategories.length === 0 && (
											<span style={{ color: "#6b6b60" }}>No subcategories for selected categories</span>
										)}
										{form.categories.length > 0 && filteredSubCategories.map((sc: any) => {
											const parentCat = typeof sc.category === "object" ? sc.category : categories.find((c) => c._id === sc.category);
											const scGender = getGenderSlug(getTaxonomyGender(parentCat));
											const genderTag = scGender ? ` (${scGender.charAt(0).toUpperCase() + scGender.slice(1)})` : "";
											return (
												<label key={sc._id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.4rem", cursor: "pointer" }}>
													<input
														type="checkbox"
														checked={form.subCategories.includes(sc._id)}
														onChange={(e) => {
															const newSubs = e.target.checked
																? [...form.subCategories, sc._id]
																: form.subCategories.filter((id: string) => id !== sc._id);
															setForm({ ...form, subCategories: newSubs });
														}}
													/>
													<span style={{ fontSize: "0.9rem" }}>{sc.name || sc.title}{genderTag}</span>
												</label>
											);
										})}
									</div>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>Styles (Multi-select)</label>
									<div
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											background: "#fff",
											maxHeight: "150px",
											overflowY: "auto",
											opacity: !form.gender ? 0.6 : 1,
											pointerEvents: !form.gender ? "none" : "auto",
										}}
									>
										{!form.gender && (
											<span style={{ color: "#6b6b60" }}>Select gender first</span>
										)}
										{form.gender && filteredStyles.map((c) => (
											<label key={c._id} style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.4rem", cursor: "pointer" }}>
												<input
													type="checkbox"
													checked={form.styles.includes(c._id)}
													onChange={(e) => {
														const newStyles = e.target.checked
															? [...form.styles, c._id]
															: form.styles.filter((id: string) => id !== c._id);
														setForm({ ...form, styles: newStyles });
													}}
												/>
												<span style={{ fontSize: "0.9rem" }}>{c.name || c.title}</span>
											</label>
										))}
									</div>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Short Description
									</label>
									<textarea
										placeholder="Write a short summary..."
										value={form.description}
										onChange={(e) => setForm({ ...form, description: e.target.value })}
										rows={3}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											resize: "vertical",
										}}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Detailed About
									</label>
									<textarea
										placeholder="Write full details. Use Enter for new lines."
										value={form.about}
										onChange={(e) => setForm({ ...form, about: toPlainText(e.target.value) })}
										rows={4}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
											resize: "vertical",
										}}
									/>
								</div>

								<label
									style={{
										gridColumn: "1 / -1",
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										gap: "1rem",
										padding: "0.9rem 1rem",
										border: "1px solid #d4d4c8",
										borderRadius: "8px",
										background: "#f9f9f7",
										cursor: "pointer",
									}}
								>
									<span style={{ display: "grid", gap: "0.2rem" }}>
										<span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#3d4a20" }}>
											Allow Customization
										</span>
										<span style={{ fontSize: "0.78rem", color: "#6b6b60" }}>
											Show the customization and gift message box on this product detail page.
										</span>
									</span>
									<span
										style={{
											position: "relative",
											width: 46,
											height: 26,
											borderRadius: 999,
											background: form.allowCustomization ? "#4a5c22" : "#d4d4c8",
											flex: "0 0 auto",
											transition: "background 0.2s ease",
										}}
									>
										<input
											type="checkbox"
											checked={form.allowCustomization}
											onChange={(e) => setForm({ ...form, allowCustomization: e.target.checked })}
											style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
										/>
										<span
											style={{
												position: "absolute",
												top: 3,
												left: form.allowCustomization ? 23 : 3,
												width: 20,
												height: 20,
												borderRadius: "50%",
												background: "#fff",
												boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
												transition: "left 0.2s ease",
												pointerEvents: "none",
											}}
										/>
									</span>
								</label>

								{form.allowCustomization && (
									<>
										<div className="input-group" style={{ gridColumn: "1 / -1", marginTop: "-0.5rem", padding: "0 1rem 1rem 1rem", borderBottom: "1px solid #e1e1d8" }}>
										<label htmlFor="maxCustomImages" style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20", marginBottom: "0.2rem" }}>
											Maximum Custom Images Allowed
										</label>
										<input
											id="maxCustomImages"
											type="number"
											min="0"
											max="10"
											value={form.maxCustomImages}
											onChange={(e) => setForm({ ...form, maxCustomImages: e.target.value })}
											style={{
												width: "100%",
												maxWidth: "200px",
												padding: "0.6rem 0.8rem",
												border: "1.5px solid #d4d4c8",
												borderRadius: "6px",
												fontSize: "0.9rem",
												outline: "none",
											}}
										/>
										<span style={{ display: "block", fontSize: "0.75rem", color: "#6b6b60", marginTop: "0.3rem" }}>
											How many images the user is allowed to upload.
										</span>
									</div>

									<div className="input-group" style={{ gridColumn: "1 / -1", marginTop: "-0.5rem", padding: "0 1rem 1rem 1rem", borderBottom: "1px solid #e1e1d8" }}>
										<label htmlFor="customImageLabels" style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20", marginBottom: "0.2rem" }}>
											Custom Image Labels (Comma-separated)
										</label>
										<input
											id="customImageLabels"
											type="text"
											value={form.customImageLabels}
											onChange={(e) => setForm({ ...form, customImageLabels: e.target.value })}
											placeholder="e.g. Image for polaroid, Image for card"
											style={{
												width: "100%",
												padding: "0.6rem 0.8rem",
												border: "1.5px solid #d4d4c8",
												borderRadius: "6px",
												fontSize: "0.9rem",
												outline: "none",
											}}
										/>
										<span style={{ display: "block", fontSize: "0.75rem", color: "#6b6b60", marginTop: "0.3rem" }}>
											Optional: Specify text regarding each image. The user will be asked to upload images for these specific labels.
										</span>
									</div>
									</>
								)}

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem", padding: "1rem", border: "1px solid #d4d4c8", borderRadius: "8px", background: "#f9f9f7" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Quantity Variants (e.g. Single, Pair)
									</label>
									<span style={{ fontSize: "0.75rem", color: "#6b6b60", marginBottom: "0.5rem" }}>
										Replaces the old "Number of items in set". Leave empty if not applicable.
									</span>
									{quantityVariants.map((qv, idx) => (
										<div key={idx} style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
											<input
												type="text"
												placeholder="Label (e.g. Single)"
												value={qv.label}
												onChange={(e) => {
													const newQv = [...quantityVariants];
													newQv[idx].label = e.target.value;
													setQuantityVariants(newQv);
												}}
												style={{ padding: "0.5rem", borderRadius: "4px", border: "1px solid #ccc", flex: 1 }}
											/>
											<input
												type="number"
												placeholder="Quantity (e.g. 1)"
												value={qv.quantity}
												onChange={(e) => {
													const newQv = [...quantityVariants];
													newQv[idx].quantity = Number(e.target.value);
													setQuantityVariants(newQv);
												}}
												style={{ padding: "0.5rem", borderRadius: "4px", border: "1px solid #ccc", flex: 1 }}
											/>
											<input
												type="number"
												placeholder="Price (₹)"
												value={qv.price}
												onChange={(e) => {
													const newQv = [...quantityVariants];
													newQv[idx].price = Number(e.target.value);
													setQuantityVariants(newQv);
												}}
												style={{ padding: "0.5rem", borderRadius: "4px", border: "1px solid #ccc", flex: 1 }}
											/>
											<button
												type="button"
												onClick={() => setQuantityVariants(quantityVariants.filter((_, i) => i !== idx))}
												style={{ background: "#ffebee", color: "#c62828", border: "none", borderRadius: "4px", padding: "0.4rem 0.6rem", cursor: "pointer" }}
											>
												Remove
											</button>
										</div>
									))}
									<button
										type="button"
										onClick={() => setQuantityVariants([...quantityVariants, { label: "", quantity: 1, price: 0 }])}
										style={{ alignSelf: "flex-start", background: "#4a5c22", color: "#fff", border: "none", borderRadius: "4px", padding: "0.5rem 1rem", fontSize: "0.8rem", cursor: "pointer", marginTop: "0.5rem" }}
									>
										+ Add Quantity Variant
									</button>
								</div>

								{/* Number of Pieces with Per-Option Pricing — only for Custom Charms / Keychains */}
								{isCharmOrKeychain && (
									<div
										style={{
											gridColumn: "1 / -1",
											border: "1.5px solid #b5c27a",
											borderRadius: "10px",
											padding: "1rem 1.1rem",
											background: "linear-gradient(135deg, #f4f7e8 0%, #fafbf2 100%)",
											display: "grid",
											gap: "0.75rem",
										}}
									>
										<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
											<span style={{ fontSize: "1rem" }}>💎</span>
											<span style={{ fontSize: "0.9rem", fontWeight: 700, color: "#3d4a20" }}>
												Piece Options with Pricing
											</span>
											<span style={{ fontSize: "0.75rem", color: "#6b6b60", marginLeft: 4 }}>
												— e.g. 3 pcs → ₹50, 5 pcs → ₹80 (flat add-on to base price)
											</span>
										</div>

										{/* Current options as chips */}
										{charmPiecePricing.length > 0 ? (
											<div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "center" }}>
												{charmPiecePricing.map((opt) => (
													<span
														key={opt.count}
														style={{
															display: "inline-flex",
															alignItems: "center",
															gap: "0.35rem",
															padding: "0.35rem 0.85rem",
															borderRadius: "999px",
															background: "#4a5c22",
															color: "#fff",
															fontSize: "0.88rem",
															fontWeight: 700,
															letterSpacing: "0.04em",
														}}
													>
														{opt.count} pcs — ₹{opt.price}
														<button
															type="button"
															onClick={() => removePieceOption(opt.count)}
															style={{
																background: "rgba(255,255,255,0.25)",
																border: "none",
																borderRadius: "50%",
																width: 18,
																height: 18,
																cursor: "pointer",
																color: "#fff",
																fontSize: 13,
																display: "flex",
																alignItems: "center",
																justifyContent: "center",
																padding: 0,
																lineHeight: 1,
															}}
															aria-label={`Remove ${opt.count} pcs`}
														>
															×
														</button>
													</span>
												))}
											</div>
										) : (
											<p style={{ fontSize: "0.8rem", color: "#9b9b8c", margin: 0 }}>
												No options added yet. Add piece counts with their add-on price (e.g. 3 pcs → ₹50).
											</p>
										)}

										{/* Add new piece-count + price option */}
										<div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
											<div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
												<label style={{ fontSize: "0.72rem", fontWeight: 600, color: "#6b6b60", textTransform: "uppercase", letterSpacing: "0.05em" }}>No. of Pieces</label>
												<input
													type="number"
													min={1}
													max={99}
													placeholder="e.g. 3"
													value={newPieceCount}
													onChange={(e) => setNewPieceCount(e.target.value)}
													onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPieceOption(); } }}
													style={{
														width: 90,
														padding: "0.5rem 0.7rem",
														border: "1px solid #b5c27a",
														borderRadius: "6px",
														fontSize: "0.95rem",
														background: "#fff",
													}}
												/>
											</div>
											<div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
												<label style={{ fontSize: "0.72rem", fontWeight: 600, color: "#6b6b60", textTransform: "uppercase", letterSpacing: "0.05em" }}>Add-on Price (₹)</label>
												<input
													type="number"
													min={0}
													placeholder="e.g. 50"
													value={newPiecePrice}
													onChange={(e) => setNewPiecePrice(e.target.value)}
													onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addPieceOption(); } }}
													style={{
														width: 110,
														padding: "0.5rem 0.7rem",
														border: "1px solid #b5c27a",
														borderRadius: "6px",
														fontSize: "0.95rem",
														background: "#fff",
													}}
												/>
											</div>
											<button
												type="button"
												onClick={addPieceOption}
												style={{
													padding: "0.5rem 1rem",
													background: "#4a5c22",
													color: "#fff",
													border: "none",
													borderRadius: "6px",
													fontWeight: 600,
													fontSize: "0.85rem",
													cursor: "pointer",
													whiteSpace: "nowrap",
													alignSelf: "flex-end",
													height: 38,
												}}
											>
												+ Add Option
											</button>
										</div>

										{/* Total number of charms available */}
										<div style={{ display: "grid", gap: "0.4rem", marginTop: "0.5rem" }}>
											<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
												Total Available Charms in Reference Image
											</label>
											<input
												type="number"
												min={1}
												value={form.totalCharms}
												onChange={(e) => handleTotalCharmsChange(e.target.value)}
												placeholder="e.g. 42"
												style={{
													width: "100%",
													padding: "0.6rem 0.8rem",
													border: "1.5px solid #d9cdb8",
													borderRadius: "8px",
													fontSize: "0.95rem",
													background: "#fff",
												}}
											/>
											<span style={{ fontSize: "0.75rem", color: "#6b6b60" }}>
												— Customers will choose their charms from Charm 1 to Charm N based on this count
											</span>
										</div>

										{/* Individual stock count per charm number */}
										{parseInt(form.totalCharms, 10) > 0 && (
											<div
												style={{
													marginTop: "0.8rem",
													padding: "1rem",
													background: "#ffffff",
													border: "1.5px solid #b5c27a",
													borderRadius: "8px",
													display: "grid",
													gap: "0.8rem",
												}}
											>
												<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
													<div>
														<div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#3d4a20" }}>
															📦 Stock Count per Charm (Charm 1 to Charm {form.totalCharms})
														</div>
														<span style={{ fontSize: "0.72rem", color: "#6b6b60" }}>
															Set stock for each charm number. Charms with 0 stock will be disabled / marked Out of Stock.
														</span>
													</div>
													{/* Bulk stock fill tool */}
													<div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
														<input
															type="number"
															min={0}
															placeholder="Bulk stock..."
															value={bulkStockInput}
															onChange={(e) => setBulkStockInput(e.target.value)}
															style={{
																width: 95,
																padding: "0.4rem 0.6rem",
																border: "1px solid #b5c27a",
																borderRadius: "6px",
																fontSize: "0.82rem",
															}}
														/>
														<button
															type="button"
															onClick={applyBulkStock}
															style={{
																padding: "0.4rem 0.8rem",
																background: "#4a5c22",
																color: "#fff",
																border: "none",
																borderRadius: "6px",
																fontSize: "0.8rem",
																fontWeight: 600,
																cursor: "pointer",
															}}
														>
															Apply to All
														</button>
													</div>
												</div>

												<div
													style={{
														display: "grid",
														gridTemplateColumns: "repeat(auto-fill, minmax(115px, 1fr))",
														gap: "0.6rem",
														maxHeight: "260px",
														overflowY: "auto",
														padding: "0.5rem",
														background: "#f9f9f6",
														borderRadius: "6px",
														border: "1px solid #ecece4",
													}}
												>
													{charmStocks.map((item) => (
														<div
															key={item.charmNumber}
															style={{
																background: "#fff",
																border: item.stock <= 0 ? "1.5px solid #f5c6cb" : "1px solid #d4d4c8",
																borderRadius: "6px",
																padding: "0.5rem",
																display: "flex",
																flexDirection: "column",
																gap: "0.3rem",
															}}
														>
															<div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
																<span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#3d4a20" }}>
																	Charm #{item.charmNumber}
																</span>
																{item.stock <= 0 && (
																	<span style={{ fontSize: "0.65rem", color: "#d9534f", fontWeight: 700 }}>
																		Out
																	</span>
																)}
															</div>
															<input
																type="number"
																min={0}
																value={item.stock}
																onChange={(e) => updateCharmStock(item.charmNumber, parseInt(e.target.value, 10) || 0)}
																style={{
																	padding: "0.35rem 0.5rem",
																	border: "1px solid #d4d4c8",
																	borderRadius: "4px",
																	fontSize: "0.85rem",
																	width: "100%",
																	boxSizing: "border-box" as const,
																	textAlign: "center",
																}}
															/>
														</div>
													))}
												</div>
											</div>
										)}
									</div>
								)}

							</div>
						)}

						{/* Step 2: Pricing */}
						{step === 2 && (
							<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.2rem" }}>
								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Price (INR) *
									</label>
									<input
										placeholder="0"
										type="number"
										value={form.price}
										onChange={(e) => setForm({ ...form, price: e.target.value })}
										required
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Discounted Price (INR)
									</label>
									<input
										placeholder="0 (Optional)"
										type="number"
										value={form.discountedPrice}
										onChange={(e) => setForm({ ...form, discountedPrice: e.target.value })}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.2rem", padding: "1rem", border: "1px solid #d4d4c8", borderRadius: "8px", background: "#f9f9f7" }}>
									<div style={{ display: "grid", gap: "0.4rem" }}>
										<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
											Cost Price (INR)
										</label>
										<input
											placeholder="0 (For profit calculation)"
											type="number"
											value={form.costPrice}
											onChange={(e) => setForm({ ...form, costPrice: e.target.value })}
											style={{
												padding: "0.7rem",
												border: "1px solid #d4d4c8",
												borderRadius: "6px",
												fontSize: "0.95rem",
											}}
										/>
									</div>
									<div style={{ display: "grid", gap: "0.4rem", alignContent: "center" }}>
										<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
											Estimated Profit
										</label>
										{(() => {
											const cp = Number(form.costPrice) || 0;
											const sp = Number(form.discountedPrice) || Number(form.price) || 0;
											if (cp > 0 && sp > 0) {
												const profit = sp - cp;
												const margin = ((profit / sp) * 100).toFixed(1);
												return (
													<div style={{ color: profit >= 0 ? "#4a5c22" : "#c62828", fontWeight: 600, fontSize: "1.1rem" }}>
														₹{profit} <span style={{ fontSize: "0.85rem", fontWeight: 500 }}>({margin}% margin)</span>
													</div>
												);
											}
											return <span style={{ color: "#6b6b60", fontSize: "0.9rem" }}>Enter price and cost price</span>;
										})()}
									</div>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Discount Tag
									</label>
									<input
										placeholder="e.g. 20% OFF or Limited Time Deal"
										value={form.discountTag}
										onChange={(e) => setForm({ ...form, discountTag: e.target.value })}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Stock Count
									</label>
									<input
										placeholder="0"
										type="number"
										value={form.stock}
										onChange={(e) => setForm({ ...form, stock: e.target.value })}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Max Quantity per Order
									</label>
									<input
										placeholder="e.g. 10"
										type="number"
										value={form.maxQuantity}
										onChange={(e) => setForm({ ...form, maxQuantity: e.target.value })}
										style={{
											padding: "0.7rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>


								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Main Product Image
									</label>
									{form.mainImage && (
										<div style={{ fontSize: "0.85rem", color: "#555", marginBottom: "0.5rem", display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
											{typeof form.mainImage === "string" ? (
												<img src={form.mainImage} alt="main" style={{ maxWidth: 120, maxHeight: 80, objectFit: 'cover', borderRadius: 6, border: '1px solid #d4d4c8' }} />
											) : (
												<strong>Pending upload</strong>
											)}
										</div>
									)}
									<input
										type="file"
										accept="image/*"
										onChange={(e) => {
											if (e.target.files?.[0]) {
												setMainImageFile(e.target.files[0]);
											}
										}}
										style={{
											padding: "0.4rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
										Gallery Images (Drag and drop to reorder display sequence)
									</label>
									<span style={{ fontSize: "0.75rem", color: "#666", marginBottom: "0.25rem" }}>
										The order shown below (#1, #2, ...) is the exact sequence images will appear in the product detail page gallery.
									</span>
									{galleryItems.length > 0 && (
										<div
											style={{
												display: "flex",
												gap: "0.75rem",
												flexWrap: "wrap",
												marginBottom: "0.6rem",
												padding: "0.6rem",
												background: "#f5f4ef",
												borderRadius: 8,
												border: "1px solid #d4d4c8",
											}}
										>
											{galleryItems.map((item, idx) => (
												<div
													key={item.id}
													draggable
													data-index={idx}
													onDragStart={() => handleDragStart(idx)}
													onDragOver={(e) => handleDragOver(e, idx)}
													onDrop={() => handleDrop(idx)}
													onTouchStart={() => handleDragStart(idx)}
													onTouchMove={handleTouchMove}
													onTouchEnd={handleTouchEnd}
													style={{
														display: "flex",
														flexDirection: "column",
														alignItems: "center",
														background: "#fff",
														border: dragOverIdx === idx ? "2px dashed #943b2a" : "1px solid #d4d4c8",
														borderRadius: 8,
														padding: "0.4rem",
														position: "relative",
														cursor: "grab",
														width: 90,
														boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
														transition: "all 0.15s ease",
														touchAction: "none",
														WebkitTouchCallout: "none",
														userSelect: "none",
													}}
												>
													<span
														style={{
															position: "absolute",
															top: 4,
															left: 4,
															background: "#3d4a20",
															color: "#fff",
															fontSize: "0.65rem",
															fontWeight: 700,
															padding: "1px 5px",
															borderRadius: 4,
															zIndex: 2,
														}}
													>
														#{idx + 1}
													</span>
													<button
														type="button"
														onClick={() => setGalleryItems((prev) => prev.filter((it) => it.id !== item.id))}
														style={{
															position: "absolute",
															top: 4,
															right: 4,
															background: "rgba(148,59,42,0.85)",
															color: "#fff",
															border: "none",
															borderRadius: "50%",
															width: 18,
															height: 18,
															fontSize: "0.7rem",
															display: "flex",
															alignItems: "center",
															justifyContent: "center",
															cursor: "pointer",
															zIndex: 2,
														}}
														title="Remove image"
													>
														×
													</button>
													{item.preview ? (
														<img
															src={item.preview}
															alt={`Gallery #${idx + 1}`}
															draggable={false}
															style={{
																width: 76,
																height: 76,
																objectFit: "cover",
																borderRadius: 6,
																marginTop: 6,
																marginBottom: 4,
																pointerEvents: "none",
															}}
														/>
													) : (
														<div
															style={{
																width: 76,
																height: 76,
																background: "#e8ead0",
																borderRadius: 6,
																marginTop: 6,
																marginBottom: 4,
																display: "flex",
																alignItems: "center",
																justifyContent: "center",
																fontSize: "0.7rem",
																color: "#555",
															}}
														>
															No Preview
														</div>
													)}
													<span
														style={{
															fontSize: "0.65rem",
															color: "#666",
															whiteSpace: "nowrap",
															overflow: "hidden",
															textOverflow: "ellipsis",
															maxWidth: 80,
														}}
													>
														{item.type === "new" && item.file ? item.file.name : "Saved image"}
													</span>
												</div>
											))}
										</div>
									)}
									<input
										type="file"
										multiple
										accept="image/*"
										onChange={(e) => {
											if (e.target.files) {
												const files = Array.from(e.target.files);
												files.forEach((file) => {
													const reader = new FileReader();
													reader.onload = () => {
														setGalleryItems((prev) => [
															...prev,
															{
																id: `new-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
																type: "new",
																file,
																preview: reader.result as string,
															},
														]);
													};
													reader.readAsDataURL(file);
												});
												e.target.value = "";
											}
										}}
										style={{
											padding: "0.4rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.95rem",
										}}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.5rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>Worn by customers (optional, max 12)</label>
									<p style={{ margin: 0, fontSize: "0.8rem", color: "#6b6b5e" }}>Real customer photos shown under the product. Leave empty and the section is hidden.</p>
									{wornItems.length > 0 && (
										<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: "0.75rem" }}>
											{wornItems.map((w) => (
												<div key={w.id} style={{ border: "1px solid #d4d4c8", borderRadius: 8, padding: 6, display: "grid", gap: 6, background: "#fff" }}>
													<div style={{ position: "relative", aspectRatio: "4 / 5", borderRadius: 6, overflow: "hidden", background: "#f1efe6" }}>
														{/* eslint-disable-next-line @next/next/no-img-element */}
														<img src={w.preview} alt="Customer photo" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
														<button type="button" aria-label="Remove photo" onClick={() => setWornItems((prev) => prev.filter((x) => x.id !== w.id))} style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", border: 0, background: "rgba(0,0,0,.65)", color: "#fff", cursor: "pointer", lineHeight: 1 }}>×</button>
													</div>
													<input
														type="text"
														value={w.caption}
														maxLength={80}
														placeholder="Caption (e.g. Priya, Mumbai)"
														onChange={(e) => setWornItems((prev) => prev.map((x) => (x.id === w.id ? { ...x, caption: e.target.value } : x)))}
														style={{ padding: "0.3rem 0.4rem", border: "1px solid #d4d4c8", borderRadius: 6, fontSize: "0.8rem", minWidth: 0 }}
													/>
												</div>
											))}
										</div>
									)}
									<input
										type="file"
										multiple
										accept="image/jpeg,image/png,image/webp,image/avif"
										disabled={wornItems.length >= 12}
										onChange={(e) => {
											const files = Array.from(e.target.files || []).slice(0, Math.max(0, 12 - wornItems.length));
											files.forEach((file) => {
												const reader = new FileReader();
												reader.onload = () => setWornItems((prev) => prev.length >= 12 ? prev : [...prev, { id: `worn-new-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`, type: "new", file, preview: reader.result as string, caption: "" }]);
												reader.readAsDataURL(file);
											});
											e.target.value = "";
										}}
										style={{ padding: "0.4rem", border: "1px solid #d4d4c8", borderRadius: "6px", fontSize: "0.95rem" }}
									/>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>Tags</label>
									<div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
										{form.tags.map((t: string) => (
											<span
												key={t}
												style={{
													background: "#e8ead0",
													color: "#2d3318",
													padding: "0.3rem 0.6rem",
													borderRadius: "100px",
													fontSize: "0.85rem",
													display: "flex",
													alignItems: "center",
													gap: "0.4rem",
													fontWeight: 500,
												}}
											>
												{t}
												<button
													type="button"
													onClick={() => removeTag(t)}
													style={{
														background: "none",
														border: "none",
														cursor: "pointer",
														color: "#943b2a",
														display: "flex",
														alignItems: "center",
														justifyContent: "center",
													}}
												>
													×
												</button>
											</span>
										))}
									</div>
									<div style={{ display: "flex", gap: "0.5rem" }}>
										<input
											placeholder="Type tag and press enter..."
											value={newTagInput}
											onChange={(e) => setNewTagInput(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													addTag(newTagInput);
												}
											}}
											list="available-tags"
											style={{
												flex: 1,
												padding: "0.7rem",
												border: "1px solid #d4d4c8",
												borderRadius: "6px",
												fontSize: "0.95rem",
											}}
										/>
										<datalist id="available-tags">
											{allTags.map((t) => (
												<option key={t} value={t} />
											))}
										</datalist>
										<button
											type="button"
											onClick={() => addTag(newTagInput)}
											style={{
												padding: "0.7rem",
												background: "#4a5c22",
												color: "#fff",
												border: "none",
												borderRadius: "6px",
												fontWeight: 500,
												cursor: "pointer",
											}}
										>
											Add Tag
										</button>
									</div>
								</div>

								<div className="input-group" style={{ gridColumn: "1 / -1", display: "grid", gap: "0.4rem" }}>
									<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>SEO Tags</label>
									<div style={{ display: "flex", gap: "0.5rem", marginBottom: "0.5rem", flexWrap: "wrap" }}>
										{form.seoTags.map((t: string) => (
											<span
												key={t}
												style={{
													background: "#f5f4ef",
													color: "#2d3318",
													padding: "0.3rem 0.6rem",
													borderRadius: "100px",
													border: "1px solid #d4d4c8",
													fontSize: "0.85rem",
													display: "flex",
													alignItems: "center",
													gap: "0.4rem",
													fontWeight: 500,
												}}
											>
												{t}
												<button
													type="button"
													onClick={() => removeSeoTag(t)}
													style={{
														background: "none",
														border: "none",
														cursor: "pointer",
														color: "#943b2a",
														display: "flex",
														alignItems: "center",
														justifyContent: "center",
													}}
												>
													×
												</button>
											</span>
										))}
									</div>
									<div style={{ display: "flex", gap: "0.5rem" }}>
										<input
											placeholder="Type SEO keyword and press enter..."
											value={newSeoTagInput}
											onChange={(e) => setNewSeoTagInput(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													addSeoTag(newSeoTagInput);
												}
											}}
											style={{
												flex: 1,
												padding: "0.7rem",
												border: "1px solid #d4d4c8",
												borderRadius: "6px",
												fontSize: "0.95rem",
											}}
										/>
										<button
											type="button"
											onClick={() => addSeoTag(newSeoTagInput)}
											style={{
												padding: "0.7rem",
												background: "#4a5c22",
												color: "#fff",
												border: "none",
												borderRadius: "6px",
												fontWeight: 500,
												cursor: "pointer",
											}}
										>
											Add SEO Tag
										</button>
									</div>
									<small style={{ color: "#6b6b60" }}>
										Used as product page SEO keywords. Example: gold necklace, gift jewellery, party earrings.
									</small>
								</div>
							</div>
						)}

						{/* Step 3: Colors & Sizes */}
						{step === 3 && (
							<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1.5rem", alignItems: "start" }}>
								{/* Colors Section */}
								<div style={{ display: "grid", gap: "0.9rem", alignContent: "start", background: "#f9f9f7", border: "1px solid #e2e2d8", borderRadius: "8px", padding: "1rem" }}>
									<h4 style={{ margin: 0, fontSize: "1rem", color: "#3d4a20", fontWeight: 600 }}>
										Colors
									</h4>
									<div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", minHeight: 40, alignItems: "flex-start" }}>
										{colors.map((color, idx) => (
											<div
												key={idx}
												style={{
													display: "flex",
													alignItems: "center",
													gap: "0.5rem",
													background: "#fff",
													padding: "0.45rem 0.6rem",
													borderRadius: "6px",
													border: "1px solid #d4d4c8",
													minHeight: 40,
												}}
											>
												<div
													style={{
														width: "24px",
														height: "24px",
														borderRadius: "4px",
														backgroundColor: color.hex,
														border: "1px solid #ccc",
													}}
												/>
												{color.existingImage && (
													<img src={color.existingImage} alt={color.name} style={{ width: 24, height: 24, objectFit: 'cover', borderRadius: 4 }} />
												)}
												{color.imageFile && (
													<span style={{ fontSize: '0.75rem', color: '#4a5c22', display: 'flex', alignItems: 'center' }}>
														<span style={{ display: 'inline-block', maxWidth: 60, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{color.imageFile.name}</span>
													</span>
												)}
												<span style={{ fontSize: "0.85rem", fontWeight: 500 }}>{color.name}</span>
												<button
													type="button"
													onClick={() => removeColor(idx)}
													style={{
														background: "none",
														border: "none",
														cursor: "pointer",
														color: "#943b2a",
														padding: 0,
													}}
												>
													×
												</button>
											</div>
										))}
									</div>

									<div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 100px", gap: "0.7rem", alignItems: "stretch" }}>
										<input
											placeholder="e.g. Gold, Silver, Red"
											value={newColor.name}
											onChange={(e) => setNewColor({ ...newColor, name: e.target.value })}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													addColor();
												}
											}}
											style={{
												padding: "0.6rem",
												border: "1px solid #d4d4c8",
												borderRadius: "4px",
												fontSize: "0.9rem",
												minHeight: 44,
												boxSizing: "border-box",
											}}
										/>
										<div style={{ position: "relative", minHeight: 44 }}>
											<input
												type="file"
												accept="image/*"
												id="color-image-upload"
												onChange={(e) => {
													if (e.target.files?.[0]) {
														setNewColor({ ...newColor, imageFile: e.target.files[0] });
													}
												}}
												style={{
													position: "absolute",
													inset: 0,
													opacity: 0,
													cursor: "pointer",
													width: "100%",
												}}
											/>
											<div style={{ 
												display: "flex", 
												alignItems: "center", 
												justifyContent: "center", 
												height: "100%", 
												border: "1px solid #d4d4c8", 
												borderRadius: "4px", 
												background: "#fff", 
												fontSize: "0.8rem", 
												color: newColor.imageFile ? "#4a5c22" : "#6b6b60" 
											}}>
												{newColor.imageFile ? '✓ Image' : '+ Image'}
											</div>
										</div>
										<button
											type="button"
											onClick={addColor}
											style={{
												padding: "0.6rem",
												background: "#4a5c22",
												color: "#fff",
												border: "none",
												borderRadius: "4px",
												fontWeight: 500,
												cursor: "pointer",
												gridColumn: "1 / -1",
												minHeight: 44,
											}}
										>
											Add Color
										</button>
									</div>
								</div>

								{/* Sizes Section */}
								<div style={{ display: "grid", gap: "0.9rem", alignContent: "start", background: "#f9f9f7", border: "1px solid #e2e2d8", borderRadius: "8px", padding: "1rem" }}>
									<h4 style={{ margin: 0, fontSize: "1rem", color: "#3d4a20", fontWeight: 600 }}>
										Sizes
									</h4>
									<div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", minHeight: 40, alignItems: "flex-start" }}>
										{sizes.map((size, idx) => (
											<span
												key={idx}
												style={{
													background: "#e8ead0",
													color: "#2d3318",
													padding: "0.45rem 0.65rem",
													borderRadius: "4px",
													fontSize: "0.9rem",
													display: "flex",
													alignItems: "center",
													gap: "0.4rem",
													fontWeight: 500,
													minHeight: 40,
													boxSizing: "border-box",
												}}
											>
												{size}
												<button
													type="button"
													onClick={() => removeSize(idx)}
													style={{
														background: "none",
														border: "none",
														cursor: "pointer",
														color: "#943b2a",
														padding: 0,
													}}
												>
													×
												</button>
											</span>
										))}
									</div>

									<div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 78px", gap: "0.7rem", alignItems: "stretch" }}>
										<input
											placeholder="e.g. XS, S, M, L, XL, XXL"
											value={newSize}
											onChange={(e) => setNewSize(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													addSize();
												}
											}}
											style={{
												padding: "0.6rem",
												border: "1px solid #d4d4c8",
												borderRadius: "4px",
												fontSize: "0.9rem",
												minHeight: 44,
												boxSizing: "border-box",
												width: "100%",
											}}
										/>
										<button
											type="button"
											onClick={addSize}
											style={{
												padding: "0.6rem 1rem",
												background: "#4a5c22",
												color: "#fff",
												border: "none",
												borderRadius: "4px",
												fontWeight: 500,
												cursor: "pointer",
												whiteSpace: "nowrap",
												minHeight: 44,
											}}
										>
											Add
										</button>
									</div>
								</div>
							</div>
						)}

						{/* Step 4: Variants */}
						{step === 4 && (
							<div style={{ display: "grid", gap: "1rem" }}>
								<h4 style={{ margin: 0, fontSize: "1rem", color: "#3d4a20", fontWeight: 600 }}>
									Product Variants (Color + Size + Stock + Image)
								</h4>

								{variants.length === 0 ? (
									<p style={{ color: "#6b6b60", fontSize: "0.9rem" }}>
										No variants yet. Add combinations of color and size with stock levels and images.
									</p>
								) : (
									<div style={{ display: "grid", gap: "0.8rem" }}>
										{variants.map((variant, idx) => (
											<div
												key={idx}
												style={{
													background: "#f9f9f7",
													padding: "1.2rem",
													borderRadius: "8px",
													border: "1px solid #d4d4c8",
													display: "flex",
													flexDirection: "column",
													gap: "1.2rem",
												}}
											>
												<div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "1rem" }}>
													<div style={{ display: "grid", gap: "0.4rem" }}>
														<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
															Color
														</label>
														<select
															value={variant.color}
															onChange={(e) => updateVariant(idx, "color", e.target.value)}
															style={{
																padding: "0.6rem",
																border: "1px solid #d4d4c8",
																borderRadius: "4px",
																fontSize: "0.9rem",
																background: "#fff",
																width: "100%",
															}}
														>
															<option value="">Select Color</option>
															{colors.map((c, i) => (
																<option key={i} value={c.name}>
																	{c.name}
																</option>
															))}
														</select>
													</div>

													<div style={{ display: "grid", gap: "0.4rem" }}>
														<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
															Size
														</label>
														<select
															value={variant.size}
															onChange={(e) => updateVariant(idx, "size", e.target.value)}
															style={{
																padding: "0.6rem",
																border: "1px solid #d4d4c8",
																borderRadius: "4px",
																fontSize: "0.9rem",
																background: "#fff",
																width: "100%",
															}}
														>
															<option value="">Select Size</option>
															{sizes.map((s, i) => (
																<option key={i} value={s}>
																	{s}
																</option>
															))}
														</select>
													</div>

													<div style={{ display: "grid", gap: "0.4rem" }}>
														<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
															Price (INR)
														</label>
														<input
															type="number"
															value={variant.price}
															onChange={(e) => updateVariant(idx, "price", e.target.value)}
															placeholder="Optional"
															style={{
																padding: "0.6rem",
																border: "1px solid #d4d4c8",
																borderRadius: "4px",
																fontSize: "0.9rem",
																width: "100%",
																boxSizing: "border-box",
															}}
														/>
													</div>

													<div style={{ display: "grid", gap: "0.4rem" }}>
														<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
															Sale Price (INR)
														</label>
														<input
															type="number"
															value={variant.salePrice || ""}
															onChange={(e) => updateVariant(idx, "salePrice", e.target.value)}
															placeholder="Optional"
															style={{
																padding: "0.6rem",
																border: "1px solid #d4d4c8",
																borderRadius: "4px",
																fontSize: "0.9rem",
																width: "100%",
																boxSizing: "border-box",
															}}
														/>
													</div>

													<div style={{ display: "grid", gap: "0.4rem" }}>
														<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
															Stock
														</label>
														<input
															type="number"
															value={variant.stock}
															onChange={(e) => updateVariant(idx, "stock", parseInt(e.target.value) || 0)}
															placeholder="0"
															style={{
																padding: "0.6rem",
																border: "1px solid #d4d4c8",
																borderRadius: "4px",
																fontSize: "0.9rem",
																width: "100%",
																boxSizing: "border-box",
															}}
														/>
													</div>
												</div>

												{/* Band Option — only for Charm/Keychain category */}
												{isCharmOrKeychain && (
													<div style={{ borderTop: "1px dashed #d4d4c8", paddingTop: "0.9rem", display: "grid", gap: "0.6rem" }}>
														<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
															<span style={{ fontSize: "0.85rem", fontWeight: 700, color: "#3d4a20" }}>🪡 Band / Chain Type</span>
															<span style={{ fontSize: "0.72rem", color: "#9b9b8c" }}>— e.g. Silver Plain, Gold Chain, Leather</span>
														</div>
														<div style={{ display: "flex", gap: "0.7rem", alignItems: "flex-end", flexWrap: "wrap" }}>
															<div style={{ display: "grid", gap: "0.2rem", flex: 1, minWidth: 140 }}>
																<label style={{ fontSize: "0.72rem", fontWeight: 600, color: "#6b6b60", textTransform: "uppercase", letterSpacing: "0.05em" }}>Band Name</label>
																<input
																	type="text"
																	placeholder="e.g. Silver Plain"
																	value={variant.bandName || ""}
																	onChange={(e) => updateVariant(idx, "bandName", e.target.value)}
																	style={{ padding: "0.5rem 0.7rem", border: "1px solid #d4d4c8", borderRadius: "6px", fontSize: "0.9rem", width: "100%", boxSizing: "border-box" as const }}
																/>
															</div>
															<div style={{ display: "grid", gap: "0.2rem", flex: "0 0 auto" }}>
																<label style={{ fontSize: "0.72rem", fontWeight: 600, color: "#6b6b60", textTransform: "uppercase", letterSpacing: "0.05em" }}>Band Photo (opt)</label>
																<div style={{ position: "relative", display: "inline-block" }}>
																	<input
																		type="file"
																		accept="image/*"
																		id={`band-img-${variant.variantIndex}`}
																		style={{ display: "none" }}
																		onChange={(e) => {
																			if (e.target.files?.[0]) {
																				updateVariant(idx, "bandImageFile", e.target.files[0]);
																				updateVariant(idx, "removeBandImage", false);
																			}
																		}}
																	/>
																	{(variant.bandImageFile || variant.bandExistingImage) ? (
																		<div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
																			<img
																				src={variant.bandImageFile ? URL.createObjectURL(variant.bandImageFile) : variant.bandExistingImage}
																				alt="Band"
																				style={{ width: 42, height: 42, objectFit: "cover", borderRadius: 6, border: "1px solid #d4d4c8" }}
																			/>
																			<button type="button" onClick={() => { updateVariant(idx, "bandImageFile", null); updateVariant(idx, "bandExistingImage", undefined); updateVariant(idx, "bandExistingImagePublicId", undefined); updateVariant(idx, "removeBandImage", true); }}
																				style={{ background: "#ffebee", color: "#c62828", border: "none", borderRadius: 4, padding: "2px 6px", cursor: "pointer", fontSize: 11 }}>
																				Remove
																			</button>
																		</div>
																	) : (
																		<label htmlFor={`band-img-${variant.variantIndex}`} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: "0.3rem", padding: "0.45rem 0.8rem", border: "1px dashed #b5c27a", borderRadius: 6, fontSize: "0.8rem", color: "#4a5c22", background: "#fff" }}>
																			<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
																			Upload Photo
																		</label>
																	)}
																</div>
															</div>
														</div>
													</div>
												)}

												<div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap", borderTop: "1px solid #e8ead0", paddingTop: "1rem" }}>
													<div style={{ display: "flex", alignItems: "flex-end", gap: "1rem", flex: 1 }}>
														<div style={{ display: "grid", gap: "0.4rem", flex: 1, maxWidth: "300px" }}>
															<label style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20" }}>
																Image
															</label>
															<input
																type="file"
																accept="image/*"
																onChange={(e) => {
																	if (e.target.files?.[0]) {
																		setVariantImageFile((prev) => ({
																			...prev,
																			[variant.variantIndex]: e.target.files![0],
																		}));
																	}
																}}
																style={{
																	padding: "0.5rem",
																	border: "1px dashed #b5c27a",
																	borderRadius: "6px",
																	fontSize: "0.85rem",
																	background: "#fff",
																	cursor: "pointer",
																	width: "100%",
																	boxSizing: "border-box",
																}}
															/>
														</div>
														
														<div style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: "42px" }}>
															{variantImageFile[variant.variantIndex] ? (
																<span style={{ color: "#4a5c22", fontWeight: 500, fontSize: "0.85rem", display: "flex", alignItems: "center", gap: "0.3rem" }}>
																	✓ <span style={{ maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{variantImageFile[variant.variantIndex].name}</span>
																</span>
															) : variant.existingImage && typeof variant.existingImage === 'string' ? (
																<img src={variant.existingImage} alt="variant" style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 6, border: '1px solid #d4d4c8' }} />
															) : null}
														</div>
													</div>

													<button
														type="button"
														onClick={() => removeVariant(idx)}
														onMouseOver={(e) => { e.currentTarget.style.background = "#c62828"; e.currentTarget.style.color = "#fff"; }}
														onMouseOut={(e) => { e.currentTarget.style.background = "#fff"; e.currentTarget.style.color = "#c62828"; }}
														style={{
															padding: "0.6rem 1.2rem",
															background: "#fff",
															color: "#c62828",
															border: "1px solid #c62828",
															borderRadius: "6px",
															fontWeight: 500,
															cursor: "pointer",
															transition: "all 0.2s ease",
															whiteSpace: "nowrap",
														}}
													>
														Remove Variant
													</button>
												</div>
											</div>
										))}
									</div>
								)}

								<button
									type="button"
									onClick={addVariant}
									style={{
										padding: "0.8rem",
										background: "#e8ead0",
										color: "#2d3318",
										border: "1px solid #b5c27a",
										borderRadius: "6px",
										fontWeight: 600,
										cursor: "pointer",
										fontSize: "0.95rem",
									}}
								>
									+ Add Variant
								</button>
							</div>
						)}

						{step === 5 && (
							<div style={{ display: "flex", flexDirection: "column", gap: "2rem" }}>
								{/* Size Chart Section */}
								<div>
									<h3 style={{ fontSize: "1.1rem", color: "#2d3715", marginBottom: "0.5rem" }}>Size Chart</h3>
									<p style={{ fontSize: "0.85rem", color: "#666", marginBottom: "1rem" }}>
										Upload a custom size chart image for this product. If left empty, the global default size chart will be used.
									</p>
									<div
										style={{
											border: "2px dashed #e0e0e0",
											borderRadius: "8px",
											padding: "1rem",
											textAlign: "center",
											cursor: "pointer",
											background: "#fafafa",
										}}
									>
										<input
											type="file"
											accept="image/*"
											id="sizeChartUpload"
											style={{ display: "none" }}
											onChange={(e) => {
												if (e.target.files && e.target.files[0]) {
													setSizeChartImageFile(e.target.files[0]);
												}
											}}
										/>
										<label htmlFor="sizeChartUpload" style={{ cursor: "pointer", display: "block" }}>
											{sizeChartImageFile ? (
												<div style={{ color: "#4a5c22", fontWeight: 500 }}>New file selected: {sizeChartImageFile.name}</div>
											) : form.sizeChartImage ? (
												<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
													{/* eslint-disable-next-line @next/next/no-img-element */}
													<img src={form.sizeChartImage} alt="Current Size Chart" style={{ height: "60px", borderRadius: "4px" }} />
													<span style={{ fontSize: "0.85rem", color: "#666" }}>Click to replace</span>
													<button
														type="button"
														onClick={(e) => {
															e.preventDefault();
															setForm({ ...form, sizeChartImage: null });
														}}
														style={{
															marginTop: "0.5rem",
															fontSize: "0.8rem",
															color: "#d32f2f",
															background: "none",
															border: "none",
															cursor: "pointer",
															textDecoration: "underline",
														}}
													>
														Remove Image (Use Default)
													</button>
												</div>
											) : (
												<div style={{ color: "#666" }}>
													<div>Click to upload a custom Size Chart image</div>
													<div style={{ fontSize: "0.8rem", marginTop: "4px" }}>Using default size chart</div>
												</div>
											)}
										</label>
									</div>
								</div>

								{/* Steps to measure it */}
								<div className="input-group" style={{ marginTop: "1.5rem" }}>
									<label htmlFor="sizeChartSteps" style={{ fontSize: "0.85rem", fontWeight: 600, color: "#3d4a20", marginBottom: "0.4rem", display: "block" }}>
										Steps to measure it
									</label>
									<textarea
										id="sizeChartSteps"
										value={form.sizeChartSteps}
										onChange={(e) => setForm({ ...form, sizeChartSteps: e.target.value })}
										placeholder="e.g. 1. Take a soft measuring tape&#10;2. Wrap it around your wrist"
										rows={4}
										style={{
											width: "100%",
											padding: "0.8rem",
											border: "1px solid #d4d4c8",
											borderRadius: "6px",
											fontSize: "0.9rem",
											fontFamily: "inherit",
											resize: "vertical",
										}}
									/>
									<span style={{ display: "block", fontSize: "0.75rem", color: "#6b6b60", marginTop: "0.4rem" }}>
										These instructions will appear below the size chart. You can use line breaks.
									</span>
								</div>


								<hr style={{ border: "none", borderTop: "1px solid #eee" }} />

								{/* Gift Box Section */}
								<div>
									<h3 style={{ fontSize: "1.1rem", color: "#2d3715", marginBottom: "0.5rem" }}>Premium Gift Box Upsell</h3>
									<p style={{ fontSize: "0.85rem", color: "#666", marginBottom: "1rem" }}>
										Configure the gift box add-on for this product. Uncheck the box below to disable the upsell entirely for this item.
									</p>

									<label style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1.5rem", cursor: "pointer" }}>
										<input
											type="checkbox"
											checked={form.giftBoxEnabled}
											onChange={(e) => setForm({ ...form, giftBoxEnabled: e.target.checked })}
											style={{ width: "18px", height: "18px", accentColor: "#4a5c22" }}
										/>
										<span style={{ fontWeight: 500, color: "#2d3715" }}>Enable Gift Box Upsell</span>
									</label>

									{form.giftBoxEnabled && (
										<div style={{ display: "flex", flexDirection: "column", gap: "1.2rem", background: "#fcfcfa", padding: "1.5rem", borderRadius: "8px", border: "1px solid #eee" }}>
											<div style={{ display: "flex", gap: "1rem" }}>
												<div style={{ flex: 2 }}>
													<label className="admin-modal-label" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#4a5c22', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Heading</label>
													<input
														type="text"
														value={form.giftBoxHeading}
														onChange={(e) => setForm({ ...form, giftBoxHeading: e.target.value })}
														style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #d1d9be', background: '#fcfcfc', fontSize: '0.95rem', color: '#2d3318', outline: 'none', transition: 'border-color 0.2s ease, box-shadow 0.2s ease' }}
														placeholder="Premium Gift Box"
													/>
												</div>
												<div style={{ flex: 1 }}>
													<label className="admin-modal-label" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#4a5c22', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Price (+₹)</label>
													<input
														type="number"
														value={form.giftBoxPrice}
														onChange={(e) => setForm({ ...form, giftBoxPrice: e.target.value })}
														style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #d1d9be', background: '#fcfcfc', fontSize: '0.95rem', color: '#2d3318', outline: 'none', transition: 'border-color 0.2s ease, box-shadow 0.2s ease' }}
														min="0"
													/>
												</div>
											</div>

											<div>
												<label className="admin-modal-label" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#4a5c22', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Description</label>
												<input
													type="text"
													value={form.giftBoxDescription}
													onChange={(e) => setForm({ ...form, giftBoxDescription: e.target.value })}
													style={{ width: '100%', padding: '0.75rem', borderRadius: '6px', border: '1px solid #d1d9be', background: '#fcfcfc', fontSize: '0.95rem', color: '#2d3318', outline: 'none', transition: 'border-color 0.2s ease, box-shadow 0.2s ease' }}
													placeholder="Rigid magnetic-close box · satin ribbon · message card"
												/>
											</div>

											<div>
												<label className="admin-modal-label" style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#4a5c22', marginBottom: '0.4rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Gift Box Image</label>
												<div
													style={{
														border: "2px dashed #e0e0e0",
														borderRadius: "8px",
														padding: "1rem",
														textAlign: "center",
														cursor: "pointer",
														background: "#fff",
													}}
												>
													<input
														type="file"
														accept="image/*"
														id="giftBoxUpload"
														style={{ display: "none" }}
														onChange={(e) => {
															if (e.target.files && e.target.files[0]) {
																setGiftBoxImageFile(e.target.files[0]);
															}
														}}
													/>
													<label htmlFor="giftBoxUpload" style={{ cursor: "pointer", display: "block" }}>
														{giftBoxImageFile ? (
															<div style={{ color: "#4a5c22", fontWeight: 500 }}>New file selected: {giftBoxImageFile.name}</div>
														) : form.giftBoxImage ? (
															<div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
																{/* eslint-disable-next-line @next/next/no-img-element */}
																<img src={form.giftBoxImage} alt="Current Gift Box" style={{ height: "60px", borderRadius: "4px" }} />
																<span style={{ fontSize: "0.85rem", color: "#666" }}>Click to replace</span>
																<button
																	type="button"
																	onClick={(e) => {
																		e.preventDefault();
																		setForm({ ...form, giftBoxImage: null });
																	}}
																	style={{
																		marginTop: "0.5rem",
																		fontSize: "0.8rem",
																		color: "#d32f2f",
																		background: "none",
																		border: "none",
																		cursor: "pointer",
																		textDecoration: "underline",
																	}}
																>
																	Remove Image (Use Default)
																</button>
															</div>
														) : (
															<div style={{ color: "#666" }}>
																<div>Click to upload a custom Gift Box image</div>
																<div style={{ fontSize: "0.8rem", marginTop: "4px" }}>Using default gift box image</div>
															</div>
														)}
													</label>
												</div>
											</div>
										</div>
									)}
								</div>

								{/* Payment Mode */}
								<div className="input-group" style={{ gridColumn: "1 / -1", padding: "1rem", background: "#f9f9f7", borderRadius: "8px", border: "1px solid #e2e2d8" }}>
									<div style={{ fontSize: "0.9rem", fontWeight: 600, color: "#3d4a20", marginBottom: "0.75rem" }}>Payment Mode</div>
									<div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
										{[
											{ value: 'cod_allowed', label: '✅ COD Allowed', desc: 'Customer can pay via Cash on Delivery' },
											{ value: 'partial_cod', label: '⚡ Partial COD Only', desc: 'Customer must pay a portion online; COD not allowed' },
											{ value: 'prepaid_only', label: '🔒 Prepaid Only', desc: 'No COD / Partial COD — full online payment required' },
										].map(opt => (
											<label key={opt.value} style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem", cursor: "pointer", padding: "0.6rem 0.8rem", borderRadius: "6px", border: `1.5px solid ${form.paymentMode === opt.value ? '#4a5c22' : '#d4d4c8'}`, background: form.paymentMode === opt.value ? '#f0f5e8' : '#fff', transition: "border-color .2s" }}>
												<input
													type="radio"
													name="paymentMode"
													value={opt.value}
													checked={form.paymentMode === opt.value}
													onChange={() => setForm({ ...form, paymentMode: opt.value })}
													style={{ marginTop: "2px", accentColor: "#4a5c22" }}
												/>
												<div>
													<div style={{ fontSize: "0.88rem", fontWeight: 600, color: "#3d4a20" }}>{opt.label}</div>
													<div style={{ fontSize: "0.78rem", color: "#888", marginTop: 2 }}>{opt.desc}</div>
												</div>
											</label>
										))}
									</div>
								</div>

							</div>
						)}

						{/* Step 6: Complete the Look (Cross Selling) */}
						{step === 6 && (
							<div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
								<div style={{ background: "#f8f9f4", padding: "1.2rem", borderRadius: "8px", border: "1px solid #dcdfd0" }}>
									<div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "0.8rem", marginBottom: "0.8rem" }}>
										<div>
											<h4 style={{ margin: "0 0 0.3rem", fontSize: "1.05rem", color: "#3d4a20", fontWeight: 600 }}>
												Complete the Look (Cross-Selling Products)
											</h4>
											<p style={{ margin: 0, fontSize: "0.85rem", color: "#666" }}>
												Select products that will be featured in the &ldquo;Complete the Look&rdquo; section on this product&apos;s detail page.
											</p>
										</div>
										<span style={{ fontSize: "0.8rem", padding: "0.3rem 0.8rem", background: "#e8ede0", color: "#3d4a20", borderRadius: "20px", fontWeight: 600 }}>
											{form.crossProducts.length} Selected
										</span>
									</div>

									{/* Search bar */}
									<div style={{ position: "relative", marginBottom: "1rem" }}>
										<input
											type="text"
											value={crossSearchQuery}
											onChange={(e) => setCrossSearchQuery(e.target.value)}
											placeholder="Search products by title..."
											style={{
												width: "100%",
												padding: "0.6rem 2.2rem 0.6rem 0.9rem",
												borderRadius: "6px",
												border: "1px solid #cbd5b5",
												fontSize: "0.9rem",
												outline: "none",
												background: "#fff",
											}}
										/>
										{crossSearchQuery && (
											<button
												type="button"
												onClick={() => setCrossSearchQuery("")}
												style={{
													position: "absolute",
													right: "0.6rem",
													top: "50%",
													transform: "translateY(-50%)",
													background: "none",
													border: "none",
													cursor: "pointer",
													fontSize: "0.9rem",
													color: "#888",
												}}
											>
												✕
											</button>
										)}
									</div>

									{/* Products Grid Picker */}
									<div
										style={{
											display: "grid",
											gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
											gap: "0.8rem",
											maxHeight: "360px",
											overflowY: "auto",
											padding: "0.4rem",
											border: "1px solid #e2e6d6",
											borderRadius: "6px",
											background: "#fff",
										}}
									>
										{availableProducts
											.filter((p) => {
												// Filter out the current product itself in edit mode
												if (productId && String(p._id) === String(productId)) return false;
												if (!crossSearchQuery.trim()) return true;
												return (p.title || "").toLowerCase().includes(crossSearchQuery.toLowerCase().trim());
											})
											.map((prod) => {
												const isSelected = form.crossProducts.includes(prod._id);
												const imgUrl = prod.mainImage || (Array.isArray((prod as any).images) ? (prod as any).images[0] : null) || "/images/hero.png";
												return (
													<div
														key={prod._id}
														onClick={() => {
															setForm((prev) => {
																const exists = prev.crossProducts.includes(prod._id);
																const newCross = exists
																	? prev.crossProducts.filter((id) => id !== prod._id)
																	: [...prev.crossProducts, prod._id];
																return { ...prev, crossProducts: newCross };
															});
														}}
														style={{
															border: `2px solid ${isSelected ? "#4a5c22" : "#e6e6dc"}`,
															background: isSelected ? "#f4f8ed" : "#fff",
															borderRadius: "6px",
															padding: "0.6rem",
															cursor: "pointer",
															transition: "all 0.15s ease",
															display: "flex",
															flexDirection: "column",
															gap: "0.4rem",
															position: "relative",
														}}
													>
														<div style={{ position: "relative", width: "100%", height: "100px", borderRadius: "4px", overflow: "hidden", background: "#f0ece1" }}>
															{/* eslint-disable-next-line @next/next/no-img-element */}
															<img
																src={imgUrl}
																alt={prod.title}
																style={{ width: "100%", height: "100%", objectFit: "cover" }}
															/>
															<div
																style={{
																	position: "absolute",
																	top: "4px",
																	right: "4px",
																	width: "20px",
																	height: "20px",
																	borderRadius: "50%",
																	background: isSelected ? "#4a5c22" : "rgba(255,255,255,0.85)",
																	color: isSelected ? "#fff" : "#999",
																	display: "flex",
																	alignItems: "center",
																	justifyContent: "center",
																	fontSize: "12px",
																	fontWeight: "bold",
																	boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
																}}
															>
																{isSelected ? "✓" : "+"}
															</div>
														</div>
														<div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
															<div
																style={{
																	fontSize: "0.82rem",
																	fontWeight: 600,
																	color: isSelected ? "#2d3815" : "#333",
																	lineHeight: 1.25,
																	overflow: "hidden",
																	textOverflow: "ellipsis",
																	display: "-webkit-box",
																	WebkitLineClamp: 2,
																	WebkitBoxOrient: "vertical",
																}}
																title={prod.title}
															>
																{prod.title}
															</div>
															{prod.price !== undefined && (
																<div style={{ fontSize: "0.78rem", color: "#6b7c3a", fontWeight: 700, marginTop: "0.3rem" }}>
																	₹{Number(prod.price).toLocaleString("en-IN")}
																</div>
															)}
														</div>
													</div>
												);
											})}

										{availableProducts.length === 0 && (
											<div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "2rem", color: "#888", fontSize: "0.85rem" }}>
												Loading products...
											</div>
										)}
									</div>
								</div>
							</div>
						)}
					</form>
				</div>

				{/* Footer with actions */}
				<div
					style={{
						padding: "1.2rem 1.5rem",
						borderTop: "1px solid rgba(74, 92, 34, 0.1)",
						background: "#fff",
						display: "flex",
						justifyContent: "space-between",
						alignItems: "center",
					}}
				>
					<button
						type="button"
						onClick={() => (step === 1 ? onClose() : setStep(step - 1))}
						disabled={loading}
						style={{
							padding: "0.6rem 1.2rem",
							background: "transparent",
							border: "1px solid #6b7c3a",
							color: "#4a5c22",
							borderRadius: "6px",
							fontWeight: 500,
							cursor: "pointer",
							transition: "0.2s",
							opacity: loading ? 0.5 : 1,
						}}
					>
						{step === 1 ? "Cancel" : "Back"}
					</button>

					<button
						type="submit"
						form="product-form"
						disabled={loading}
						style={{
							padding: "0.6rem 1.5rem",
							background: "#4a5c22",
							color: "#f5e6b8",
							border: "none",
							borderRadius: "6px",
							fontWeight: 600,
							letterSpacing: "0.05em",
							cursor: "pointer",
							display: "flex",
							alignItems: "center",
							gap: "0.5rem",
							opacity: loading ? 0.7 : 1,
						}}
					>
						{step === steps.length
							? loading
								? "Saving..."
								: mode === "edit"
								? "Save Changes"
								: "Publish Product"
							: "Continue"}
					</button>
				</div>
			</div>
		</div>
	);
}
