
const menuData = [
  {
    name: "Chicken À La Cream",
    category: "chicken",
    description:
      "Juicy chicken and mushrooms in a creamy white sauce with white wine and brandy.",
    price: 720,
    ingredients: [
      "Chicken",
      "Mushrooms",
      "White sauce",
      "White wine",
      "Brandy"
    ],
    allergens: [],
    imageUrl:
      "https://www.blogpreston.co.uk/wp-content/uploads/2025/01/Tugra-Meathouse-chicken-a-la-creme-720x540.jpg",
    available: true
  },
  {
    name: "Souvlaki Chicken",
    category: "chicken",
    description:
      "Grilled chicken skewers with green peppers, colorful bell peppers and onions.",
    price: 720,
    ingredients: [
      "Chicken",
      "Green peppers",
      "Bell peppers",
      "Onions"
    ],
    allergens: [],
    imageUrl:
      "https://d1w7312wesee68.cloudfront.net/Rato-h2Q8At_twRJnMzkHjCWEPQYoU9SLV9ji8QTVr8/resize%3Afit%3A720%3A720/plain/s3%3A/toasttab/restaurants/restaurant-91108000000000000/menu/items/4/item-600000003736080484_1697219717.jpg",
    available: true
  },
  {
    name: "Chicken Pane",
    category: "chicken",
    description:
      "Breaded and fried chicken, crispy outside and tender inside.",
    price: 550,
    ingredients: [
      "Chicken",
      "Breadcrumbs"
    ],
    allergens: [],
    imageUrl:
      "https://glovo.dhmedia.io/image/menus-glovo/products/2affd86d1e897ef52bfce01a492b9c9afff009811e125e98207f563bfbdd42e3",
    available: true
  },
  {
    name: "Moussaka",
    category: "meat",
    description:
      "Layers of eggplant, potatoes and ground beef topped with creamy bechamel sauce.",
    price: 450,
    size: "small",
    ingredients: [
      "Eggplant",
      "Potatoes",
      "Ground beef",
      "Bechamel sauce"
    ],
    allergens: [],
    imageUrl:
      "https://recipeshood.com/cdn-cgi/image/fit%3Dcontain%2Cwidth%3D768%2Cquality%3D80%2Cformat%3Dauto/assets/images/1762939368385-7pbcpin2.webp",
    available: true
  },
  {
    name: "Pastitsio",
    category: "meat",
    description:
      "Penne pasta with seasoned ground beef, bechamel sauce and melted mozzarella, baked until golden.",
    price: 450,
    size: "small",
    ingredients: [
      "Penne pasta",
      "Ground beef",
      "Bechamel sauce",
      "Mozzarella"
    ],
    allergens: [],
    imageUrl:
      "https://recipe-images.openrcp.com/cdn-cgi/image/metadata%3Dnone%2Cwidth%3D400%2Cheight%3D400%2Cf%3Dauto%2Cfit%3Dcover/recipetin-eats/pastitsio-greek-pasta-bake/74373",
    available: true
  },
  {
    name: "Stifado",
    category: "meat",
    description:
      "Slow-cooked beef cubes with baby onions in a rich wine sauce.",
    price: 720,
    ingredients: [
      "Beef",
      "Baby onions",
      "Wine sauce"
    ],
    allergens: [],
    imageUrl:
      "https://static.wixstatic.com/media/a3ac17_75ebd47137e44dddb3932e3eee8d1ab1~mv2.png/v1/fill/w_649%2Ch_470%2Cal_c%2Cq_85%2Cusm_0.66_1.00_0.01%2Cenc_avif%2Cquality_auto/Image-empty-state.png",
    available: true
  },
  {
    name: "Lamb Chops",
    category: "meat",
    description:
      "Grilled lamb chops seasoned to perfection, tender and juicy.",
    price: 800,
    ingredients: [
      "Lamb"
    ],
    allergens: [],
    imageUrl:
      "https://amza.ro/wp-content/uploads/2024/08/MG_9205-1024x683.jpg",
    available: true
  },
  {
    name: "Bifteki",
    category: "meat",
    description:
      "Grilled minced beef patties stuffed with mozzarella, green peppers and olives.",
    price: 720,
    ingredients: [
      "Ground beef",
      "Mozzarella",
      "Green peppers",
      "Olives"
    ],
    allergens: [],
    imageUrl:
      "https://www.gurkerl.at/cdn-cgi/image/f%3Dauto%2Cw%3D800%2Ch%3D600%2Cfit%3Dcover/https%3A/cdn.gurkerl.at/images/meals/large/recipe_925_1777359250707_greek-bifteki-with-feta-filling_38c3d147.jpg",
    available: true
  },
  {
    name: "Lemon-Glazed Salmon",
    category: "seafood",
    description:
      "Grilled Atlantic salmon fillet finished with a fresh lemon butter sauce.",
    price: 975,
    ingredients: [
      "Atlantic salmon",
      "Lemon",
      "Butter"
    ],
    allergens: [],
    imageUrl:
      "https://cloudfront-us-east-1.images.arcpublishing.com/infobae/QSAAWDZTH5GL5N4JPAVGS53QIE.jpg",
    available: true
  },
  {
    name: "Seafood Ragout",
    category: "seafood",
    description:
      "Shrimp, calamari and fish fillet in rich tomato sauce, topped with melted mozzarella and baked.",
    price: 850,
    ingredients: [
      "Shrimp",
      "Calamari",
      "Fish fillet",
      "Tomato sauce",
      "Mozzarella"
    ],
    allergens: [],
    imageUrl:
      "https://wanderon-images.gumlet.io/blogs/new/2024/06/camarons-a-la-sauce-piquante.jpg?auto=compress%2Cformat&w=768",
    available: true
  },
  {
    name: "Calamari",
    category: "seafood",
    description:
      "Golden crispy fried calamari served with a tangy dipping sauce.",
    price: 680,
    ingredients: [
      "Calamari",
      "Dipping sauce"
    ],
    allergens: [],
    imageUrl:
      "https://static.spotapps.co/spots/46/ba5893cc9b4970930c266f13f38add/full",
    available: true
  },
  {
    name: "King Prawns Saganaki",
    category: "seafood",
    description:
      "King prawns simmered in red sauce with feta cheese and ouzo, topped with mozzarella and baked.",
    price: 850,
    ingredients: [
      "King prawns",
      "Red sauce",
      "Feta cheese",
      "Ouzo",
      "Mozzarella"
    ],
    allergens: [],
    imageUrl:
      "https://www.agorafood.ae/web/image/product.template/1412/image_1024?unique=4339267",
    available: true
  }
];

export default menuData;

