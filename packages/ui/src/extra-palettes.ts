// LifeOS's role mapping keeps all existing Catppuccin-named CSS tokens available.
// Original source colors are credited in docs/specs/theme-palettes.md. Extra
// contrast-adjusted shades support app controls, not changes to the upstream schemes.
type Palette = Record<string, string>;

const coffeeCream: Palette = {
  rosewater: '#a64b50', flamingo: '#9f524e', pink: '#934e5a', mauve: '#805135',
  red: '#96333a', maroon: '#95474b', peach: '#a05224', yellow: '#755017',
  green: '#365b40', teal: '#356b60', sky: '#396b7c', sapphire: '#315b72',
  blue: '#315f6a', lavender: '#73503b', text: '#36271f', subtext1: '#514035',
  subtext0: '#604b3d', overlay2: '#786357', overlay1: '#8d7769', overlay0: '#ac9789',
  surface2: '#cfbca9', surface1: '#dfcdbc', surface0: '#eaddce',
  base: '#f7f0e6', mantle: '#eee3d5', crust: '#e4d5c5', paper: '#fff9f0',
};

const rosePine: Palette = {
  rosewater: '#ebbcba', flamingo: '#ebbcba', pink: '#eb6f92', mauve: '#c4a7e7',
  red: '#eb6f92', maroon: '#da8ca6', peach: '#e8a888', yellow: '#f6c177',
  green: '#a1c5a8', teal: '#85bfae', sky: '#b1dce4', sapphire: '#6eaabf',
  blue: '#9ccfd8', lavender: '#c4a7e7', text: '#e0def4', subtext1: '#b7b2ce',
  subtext0: '#a39fbb', overlay2: '#908caa', overlay1: '#6e6a86', overlay0: '#524f67',
  surface2: '#403d52', surface1: '#312e44', surface0: '#26233a',
  base: '#191724', mantle: '#1f1d2e', crust: '#171521',
  rose: '#ebbcba', love: '#eb6f92', gold: '#f6c177', pine: '#31748f', foam: '#9ccfd8', iris: '#c4a7e7',
};

const rosePineMoon: Palette = {
  ...rosePine,
  rosewater: '#ea9a97', flamingo: '#ea9a97', pink:'#f78eab', red:'#f78eab',
  base: '#232136', mantle: '#2a273f', crust: '#1e1d30',
  surface0: '#393552', surface1: '#44405d', surface2: '#504b68',
  subtext0: '#b3aecb', subtext1: '#c3bfd7', rose: '#ea9a97', pine: '#3e8fb0',
};

const rosePineDawn: Palette = {
  rosewater: '#a34e52', flamingo: '#a34e52', pink: '#9b475e', mauve: '#6e527f',
  red: '#9b4258', maroon: '#9b4258', peach: '#a45d37', yellow: '#825d20',
  green: '#426b55', teal: '#346a68', sky: '#47798b', sapphire: '#2b5e78',
  blue: '#286983', lavender: '#6e527f', text: '#464261', subtext1: '#56516e',
  subtext0: '#605b76', overlay2: '#797593', overlay1: '#9893a5', overlay0: '#c1b9c5',
  surface2: '#ded1cc', surface1: '#e9ddd5', surface0: '#f2e9e1',
  base: '#faf4ed', mantle: '#fffaf3', crust: '#f2e9e1', paper: '#fffaf3',
  rose: '#d7827e', love: '#b4637a', gold: '#ea9d34', pine: '#286983', foam: '#56949f', iris: '#907aa9',
};

const pinkCatBoo: Palette = {
  rosewater: '#fff0f5', flamingo: '#f3b4bf', pink: '#fe7c8e', mauve: '#dcbff2',
  red: '#ff7f9d', maroon: '#eba4ac', peach: '#ffc85b', yellow: '#fae8b6',
  green: '#70ccaa', teal: '#58b896', sky: '#a2c2eb', sapphire: '#82b2de',
  blue: '#a2c2eb', lavender: '#dcbff2', text: '#fff0f5', subtext1: '#eddbe7',
  subtext0: '#c5c8c6', overlay2: '#a0a3b3', overlay1: '#85899c', overlay0: '#707485',
  surface2: '#565970', surface1: '#414458', surface0: '#333649',
  base: '#202330', mantle: '#2d2f42', crust: '#191b25',
};

export const EXTRA_PALETTES = {
  'coffee-cream': coffeeCream,
  'rose-pine': rosePine,
  'rose-pine-moon': rosePineMoon,
  'rose-pine-dawn': rosePineDawn,
  'pink-cat-boo': pinkCatBoo,
} as const;
