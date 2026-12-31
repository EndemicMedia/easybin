// --- Tailwind Color Mappings ---
const binColorClasses = {
    'us-recyclable': 'bg-blue-600',
    'us-organic': 'bg-green-600',
    'us-general-waste': 'bg-gray-700',
    'us-hazardous': 'bg-red-600',
    'de-recyclable-yellow': 'bg-yellow-500',
    'de-recyclable-paper': 'bg-blue-500',
    'de-recyclable-glass': 'bg-green-700',
    'de-organic': 'bg-lime-600', // Adjusted from brown/green to lime for distinction
    'de-general-waste': 'bg-gray-800',
    'de-hazardous': 'bg-red-500',
    'it-recyclable-plastic_metal': 'bg-yellow-400',
    'it-recyclable-paper': 'bg-blue-500',
    'it-recyclable-glass': 'bg-green-600',
    'it-organic': 'bg-amber-800', // Changed from yellow-800 to avoid clash
    'it-general-waste': 'bg-slate-500',
    'it-hazardous': 'bg-red-700',
    'br-recyclable-paper': 'bg-blue-500',
    'br-recyclable-plastic': 'bg-red-500',
    'br-recyclable-glass': 'bg-green-600',
    'br-recyclable-metal': 'bg-yellow-400',
    'br-organic': 'bg-amber-800', // Using brown-ish color
    'br-general-waste': 'bg-gray-700',
    'br-hazardous': 'bg-orange-500', // Orange is common for hazardous in Brazil
    'default-recyclable': 'bg-blue-500',
    'default-organic': 'bg-green-500',
    'default-general-waste': 'bg-gray-500',
    'default-hazardous': 'bg-red-500',
    'error-bin': 'bg-gray-400'
};

const binBorderColorClasses = {
    'us-recyclable': 'border-blue-600',
    'us-organic': 'border-green-600',
    'us-general-waste': 'border-gray-700',
    'us-hazardous': 'border-red-600',
    'de-recyclable-yellow': 'border-yellow-500',
    'de-recyclable-paper': 'border-blue-500',
    'de-recyclable-glass': 'border-green-700',
    'de-organic': 'border-lime-600',
    'de-general-waste': 'border-gray-800',
    'de-hazardous': 'border-red-500',
    'it-recyclable-plastic_metal': 'border-yellow-400',
    'it-recyclable-paper': 'border-blue-500',
    'it-recyclable-glass': 'border-green-600',
    'it-organic': 'border-amber-800',
    'it-general-waste': 'border-slate-500',
    'it-hazardous': 'border-red-700',
    'br-recyclable-paper': 'border-blue-500',
    'br-recyclable-plastic': 'border-red-500',
    'br-recyclable-glass': 'border-green-600',
    'br-recyclable-metal': 'border-yellow-400',
    'br-organic': 'border-amber-800',
    'br-general-waste': 'border-gray-700',
    'br-hazardous': 'border-orange-500',
    'default-recyclable': 'border-blue-500',
    'default-organic': 'border-green-500',
    'default-general-waste': 'border-gray-500',
    'default-hazardous': 'border-red-500',
    'error-bin': 'border-gray-400'
};