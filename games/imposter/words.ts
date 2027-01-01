// Secret words by category. Each has a hint: close enough to help the
// imposter bluff, vague enough not to give the word away.

export type Word = { word: string; hint: string };

export const CATEGORIES: Record<string, Word[]> = {
  Food: [
    { word: "Biryani", hint: "Rice" }, { word: "Dosa", hint: "Breakfast" }, { word: "Pizza", hint: "Cheese" },
    { word: "Samosa", hint: "Snack" }, { word: "Ice cream", hint: "Cold" }, { word: "Chai", hint: "Drink" },
    { word: "Mango", hint: "Fruit" }, { word: "Popcorn", hint: "Cinema" }, { word: "Burger", hint: "Bun" },
    { word: "Noodles", hint: "Bowl" }, { word: "Chocolate", hint: "Sweet" }, { word: "Idli", hint: "Steamed" },
    { word: "Pani puri", hint: "Street" }, { word: "Omelette", hint: "Eggs" }, { word: "Sandwich", hint: "Bread" },
    { word: "Paneer", hint: "Curry" }, { word: "Coconut", hint: "Tree" }, { word: "Honey", hint: "Sticky" },
  ],
  Places: [
    { word: "Beach", hint: "Sand" }, { word: "Airport", hint: "Travel" }, { word: "Hospital", hint: "Doctor" },
    { word: "Library", hint: "Quiet" }, { word: "Temple", hint: "Prayer" }, { word: "Cinema", hint: "Screen" },
    { word: "School", hint: "Bell" }, { word: "Railway station", hint: "Platform" }, { word: "Zoo", hint: "Cages" },
    { word: "Gym", hint: "Sweat" }, { word: "Market", hint: "Shopping" }, { word: "Hotel", hint: "Room" },
    { word: "Stadium", hint: "Crowd" }, { word: "Bank", hint: "Queue" }, { word: "Mountain", hint: "Climb" },
    { word: "Wedding hall", hint: "Party" },
  ],
  Animals: [
    { word: "Elephant", hint: "Big" }, { word: "Cat", hint: "Pet" }, { word: "Peacock", hint: "Feathers" },
    { word: "Shark", hint: "Sea" }, { word: "Monkey", hint: "Trees" }, { word: "Cow", hint: "Milk" },
    { word: "Snake", hint: "Long" }, { word: "Penguin", hint: "Ice" }, { word: "Camel", hint: "Desert" },
    { word: "Owl", hint: "Night" }, { word: "Tiger", hint: "Stripes" }, { word: "Crocodile", hint: "River" },
    { word: "Parrot", hint: "Talks" }, { word: "Butterfly", hint: "Wings" }, { word: "Dog", hint: "Loyal" },
  ],
  Jobs: [
    { word: "Doctor", hint: "Care" }, { word: "Teacher", hint: "Class" }, { word: "Pilot", hint: "Sky" },
    { word: "Chef", hint: "Kitchen" }, { word: "Police officer", hint: "Uniform" }, { word: "Farmer", hint: "Fields" },
    { word: "Barber", hint: "Scissors" }, { word: "Dentist", hint: "Chair" }, { word: "Tailor", hint: "Thread" },
    { word: "Firefighter", hint: "Hose" }, { word: "Photographer", hint: "Flash" }, { word: "Engineer", hint: "Build" },
    { word: "Astronaut", hint: "Space" }, { word: "Cricketer", hint: "Team" }, { word: "Delivery rider", hint: "Parcel" },
  ],
  Sports: [
    { word: "Cricket", hint: "Bat" }, { word: "Football", hint: "Goal" }, { word: "Badminton", hint: "Net" },
    { word: "Chess", hint: "Board" }, { word: "Swimming", hint: "Water" }, { word: "Kabaddi", hint: "Breath" },
    { word: "Tennis", hint: "Court" }, { word: "Boxing", hint: "Gloves" }, { word: "Cycling", hint: "Wheels" },
    { word: "Carrom", hint: "Striker" }, { word: "Basketball", hint: "Hoop" }, { word: "Skating", hint: "Glide" },
    { word: "Archery", hint: "Target" }, { word: "Hockey", hint: "Stick" },
  ],
  "At home": [
    { word: "Fridge", hint: "Kitchen" }, { word: "Pillow", hint: "Soft" }, { word: "Umbrella", hint: "Rain" },
    { word: "Mirror", hint: "Look" }, { word: "Toothbrush", hint: "Morning" }, { word: "Television", hint: "Remote" },
    { word: "Ceiling fan", hint: "Spin" }, { word: "Pressure cooker", hint: "Whistle" }, { word: "Broom", hint: "Floor" },
    { word: "Alarm clock", hint: "Wake" }, { word: "Candle", hint: "Light" }, { word: "Bucket", hint: "Water" },
    { word: "Sofa", hint: "Sit" }, { word: "Charger", hint: "Phone" }, { word: "Calendar", hint: "Date" },
  ],
  Travel: [
    { word: "Auto rickshaw", hint: "Three" }, { word: "Train", hint: "Tracks" }, { word: "Aeroplane", hint: "Wings" },
    { word: "Bicycle", hint: "Pedal" }, { word: "Boat", hint: "Water" }, { word: "Bus", hint: "Stop" },
    { word: "Passport", hint: "Border" }, { word: "Suitcase", hint: "Pack" }, { word: "Helmet", hint: "Head" },
    { word: "Taxi", hint: "Fare" }, { word: "Metro", hint: "Underground" }, { word: "Map", hint: "Way" },
    { word: "Tent", hint: "Camp" }, { word: "Ticket", hint: "Seat" },
  ],
};

export const CATEGORY_NAMES = Object.keys(CATEGORIES);
