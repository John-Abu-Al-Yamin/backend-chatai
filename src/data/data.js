
const menuData = [
  {
    name: "Chicken À La Cream",
    category: "chicken",
    course: "main",
    description:
      "Juicy chicken and mushrooms in a creamy white sauce with white wine and brandy.",
    price: 720,
    currency: null,
    ingredients: [
      "Chicken",
      "Mushrooms",
      "White sauce",
      "White wine",
      "Brandy"
    ],
    preparation: {
      method: null,
      sauce: "creamy white sauce with white wine and brandy",
      cookingStyle: null
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["creamy", "savory"],
      texture: ["juicy"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://www.blogpreston.co.uk/wp-content/uploads/2025/01/Tugra-Meathouse-chicken-a-la-creme-720x540.jpg",
    images: ["https://www.blogpreston.co.uk/wp-content/uploads/2025/01/Tugra-Meathouse-chicken-a-la-creme-720x540.jpg"],
    available: true
  },
  {
    name: "Souvlaki Chicken",
    category: "chicken",
    course: "main",
    description:
      "Grilled chicken skewers with green peppers, colorful bell peppers and onions.",
    price: 720,
    currency: null,
    ingredients: [
      "Chicken",
      "Green peppers",
      "Bell peppers",
      "Onions"
    ],
    preparation: {
      method: "grilled",
      sauce: null,
      cookingStyle: "skewers"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "smoky"],
      texture: ["juicy"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://d1w7312wesee68.cloudfront.net/Rato-h2Q8At_twRJnMzkHjCWEPQYoU9SLV9ji8QTVr8/resize%3Afit%3A720%3A720/plain/s3%3A/toasttab/restaurants/restaurant-91108000000000000/menu/items/4/item-600000003736080484_1697219717.jpg",
    images: ["https://d1w7312wesee68.cloudfront.net/Rato-h2Q8At_twRJnMzkHjCWEPQYoU9SLV9ji8QTVr8/resize%3Afit%3A720%3A720/plain/s3%3A/toasttab/restaurants/restaurant-91108000000000000/menu/items/4/item-600000003736080484_1697219717.jpg"],
    available: true
  },
  {
    name: "Chicken Pane",
    category: "chicken",
    course: "main",
    description:
      "Breaded and fried chicken, crispy outside and tender inside.",
    price: 550,
    currency: null,
    ingredients: [
      "Chicken",
      "Breadcrumbs"
    ],
    preparation: {
      method: "fried",
      sauce: null,
      cookingStyle: "breaded"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory"],
      texture: ["crispy", "tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://glovo.dhmedia.io/image/menus-glovo/products/2affd86d1e897ef52bfce01a492b9c9afff009811e125e98207f563bfbdd42e3",
    images: ["https://glovo.dhmedia.io/image/menus-glovo/products/2affd86d1e897ef52bfce01a492b9c9afff009811e125e98207f563bfbdd42e3"],
    available: true
  },
  {
    name: "Moussaka",
    category: "meat",
    course: "main",
    description:
      "Layers of eggplant, potatoes and ground beef topped with creamy bechamel sauce.",
    price: 450,
    currency: null,
    size: "small",
    ingredients: [
      "Eggplant",
      "Potatoes",
      "Ground beef",
      "Bechamel sauce"
    ],
    preparation: {
      method: "baked",
      sauce: "bechamel sauce",
      cookingStyle: "layered"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["creamy", "savory"],
      texture: ["soft", "creamy"],
      portionSize: "small",
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://recipeshood.com/cdn-cgi/image/fit%3Dcontain%2Cwidth%3D768%2Cquality%3D80%2Cformat%3Dauto/assets/images/1762939368385-7pbcpin2.webp",
    images: ["https://recipeshood.com/cdn-cgi/image/fit%3Dcontain%2Cwidth%3D768%2Cquality%3D80%2Cformat%3Dauto/assets/images/1762939368385-7pbcpin2.webp"],
    available: true
  },
  {
    name: "Pastitsio",
    category: "meat",
    course: "main",
    description:
      "Penne pasta with seasoned ground beef, bechamel sauce and melted mozzarella, baked until golden.",
    price: 450,
    currency: null,
    size: "small",
    ingredients: [
      "Penne pasta",
      "Ground beef",
      "Bechamel sauce",
      "Mozzarella"
    ],
    preparation: {
      method: "baked",
      sauce: "bechamel sauce",
      cookingStyle: "baked until golden"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "creamy", "rich"],
      texture: ["soft", "creamy"],
      portionSize: "small",
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://recipe-images.openrcp.com/cdn-cgi/image/metadata%3Dnone%2Cwidth%3D400%2Cheight%3D400%2Cf%3Dauto%2Cfit%3Dcover/recipetin-eats/pastitsio-greek-pasta-bake/74373",
    images: ["https://recipe-images.openrcp.com/cdn-cgi/image/metadata%3Dnone%2Cwidth%3D400%2Cheight%3D400%2Cf%3Dauto%2Cfit%3Dcover/recipetin-eats/pastitsio-greek-pasta-bake/74373"],
    available: true
  },
  {
    name: "Stifado",
    category: "meat",
    course: "main",
    description:
      "Slow-cooked beef cubes with baby onions in a rich wine sauce.",
    price: 720,
    currency: null,
    ingredients: [
      "Beef",
      "Baby onions",
      "Wine sauce"
    ],
    preparation: {
      method: "slow-cooked",
      sauce: "rich wine sauce",
      cookingStyle: null
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "rich"],
      texture: ["tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://static.wixstatic.com/media/a3ac17_75ebd47137e44dddb3932e3eee8d1ab1~mv2.png/v1/fill/w_649%2Ch_470%2Cal_c%2Cq_85%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/Image-empty-state.png",
    images: ["https://static.wixstatic.com/media/a3ac17_75ebd47137e44dddb3932e3eee8d1ab1~mv2.png/v1/fill/w_649%2Ch_470%2Cal_c%2Cq_85%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/Image-empty-state.png"],
    available: true
  },
  {
    name: "Lamb Chops",
    category: "meat",
    course: "main",
    description:
      "Grilled lamb chops seasoned to perfection, tender and juicy.",
    price: 800,
    currency: null,
    ingredients: [
      "Lamb"
    ],
    preparation: {
      method: "grilled",
      sauce: null,
      cookingStyle: "seasoned"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory"],
      texture: ["tender", "juicy"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://amza.ro/wp-content/uploads/2024/08/MG_9205-1024x683.jpg",
    images: ["https://amza.ro/wp-content/uploads/2024/08/MG_9205-1024x683.jpg"],
    available: true
  },
  {
    name: "Bifteki",
    category: "meat",
    course: "main",
    description:
      "Grilled minced beef patties stuffed with mozzarella, green peppers and olives.",
    price: 720,
    currency: null,
    ingredients: [
      "Ground beef",
      "Mozzarella",
      "Green peppers",
      "Olives"
    ],
    preparation: {
      method: "grilled",
      sauce: null,
      cookingStyle: "stuffed patties"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory"],
      texture: ["juicy", "tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://www.gurkerl.at/cdn-cgi/image/f%3Dauto%2Cw%3D800%2Ch%3D600%2Cfit%3Dcover/https%3A/cdn.gurkerl.at/images/meals/large/recipe_925_1777359250707_greek-bifteki-with-feta-filling_38c3d147.jpg",
    images: ["https://www.gurkerl.at/cdn-cgi/image/f%3Dauto%2Cw%3D800%2Ch%3D600%2Cfit%3Dcover/https%3A/cdn.gurkerl.at/images/meals/large/recipe_925_1777359250707_greek-bifteki-with-feta-filling_38c3d147.jpg"],
    available: true
  },
  {
    name: "Lemon-Glazed Salmon",
    category: "seafood",
    course: "main",
    description:
      "Grilled Atlantic salmon fillet finished with a fresh lemon butter sauce.",
    price: 975,
    currency: null,
    ingredients: [
      "Atlantic salmon",
      "Lemon",
      "Butter"
    ],
    preparation: {
      method: "grilled",
      sauce: "fresh lemon butter sauce",
      cookingStyle: "glazed"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["tangy", "savory", "rich"],
      texture: ["tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://cloudfront-us-east-1.images.arcpublishing.com/infobae/QSAAWDZTH5GL5N4JPAVGS53QIE.jpg",
    images: ["https://cloudfront-us-east-1.images.arcpublishing.com/infobae/QSAAWDZTH5GL5N4JPAVGS53QIE.jpg"],
    available: true
  },
  {
    name: "Seafood Ragout",
    category: "seafood",
    course: "main",
    description:
      "Shrimp, calamari and fish fillet in rich tomato sauce, topped with melted mozzarella and baked.",
    price: 850,
    currency: null,
    ingredients: [
      "Shrimp",
      "Calamari",
      "Fish fillet",
      "Tomato sauce",
      "Mozzarella"
    ],
    preparation: {
      method: "baked",
      sauce: "rich tomato sauce",
      cookingStyle: "baked"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "rich"],
      texture: ["tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://wanderon-images.gumlet.io/blogs/new/2024/06/camarons-a-la-sauce-piquante.jpg?auto=compress%2Cformat&w=768",
    images: ["https://wanderon-images.gumlet.io/blogs/new/2024/06/camarons-a-la-sauce-piquante.jpg?auto=compress%2Cformat&w=768"],
    available: true
  },
  {
    name: "Calamari",
    category: "seafood",
    course: "main",
    description:
      "Golden crispy fried calamari served with a tangy dipping sauce.",
    price: 680,
    currency: null,
    ingredients: [
      "Calamari",
      "Dipping sauce"
    ],
    preparation: {
      method: "fried",
      sauce: "tangy dipping sauce",
      cookingStyle: "golden crispy fried"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "tangy"],
      texture: ["crispy"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://static.spotapps.co/spots/46/ba5893cc9b4970930c266f13f38add/full",
    images: ["https://static.spotapps.co/spots/46/ba5893cc9b4970930c266f13f38add/full"],
    available: true
  },
  {
    name: "King Prawns Saganaki",
    category: "seafood",
    course: "main",
    description:
      "King prawns simmered in red sauce with feta cheese and ouzo, topped with mozzarella and baked.",
    price: 850,
    currency: null,
    ingredients: [
      "King prawns",
      "Red sauce",
      "Feta cheese",
      "Ouzo",
      "Mozzarella"
    ],
    preparation: {
      method: "baked",
      sauce: "red sauce",
      cookingStyle: "simmered then baked"
    },
    dietary: {
      vegetarian: null,
      vegan: null,
      glutenFree: null,
      dairyFree: null,
      lowCarb: null
    },
    characteristics: {
      flavor: ["savory", "rich"],
      texture: ["tender"],
      portionSize: null,
      heaviness: null
    },
    allergens: {
      contains: [],
      mayContain: [],
      verified: false
    },
    imageUrl: "https://www.agorafood.ae/web/image/product.template/1412/image_1024?unique=4339267",
    images: ["https://www.agorafood.ae/web/image/product.template/1412/image_1024?unique=4339267"],
    available: true
  }
];

export default menuData;
