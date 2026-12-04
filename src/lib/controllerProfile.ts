export type ControllerFamily = "playstation" | "xbox" | "switch" | "generic";

export type ControllerAction =
  | "confirm"
  | "back"
  | "alt"
  | "squad"
  | "prev_tab"
  | "next_tab"
  | "prev_sub"
  | "next_sub"
  | "ranks"
  | "settings"
  | "move"
  | "scroll";

export interface DetectedControllerProfile {
  family: ControllerFamily;
  shortName: string;
  confirmButtonIndex: number;
  backButtonIndex: number;
  altButtonIndex: number;
  squadButtonIndex: number;
}

/**
 * Auto-detects the connected controller family from the Web Gamepad API `gamepad.id` string
 * (USB Vendor/Product IDs + device names across Windows XInput, HID, Bluetooth, Steam Input, DS4Windows).
 */
export function detectControllerProfile(rawId: string): DetectedControllerProfile {
  const id = String(rawId || "").toLowerCase();

  // Sony PlayStation (DualSense PS5, DualSense Edge, DualShock 4, DualShock 3, Vendor 054c)
  if (
    /dualsense|dualshock|playstation|wireless controller|sony|054c|0ce6|0df2|05c4|09cc|ps5|ps4/.test(id)
  ) {
    const isPs5 = /dualsense|0ce6|0df2|ps5/.test(id);
    const isPs4 = /dualshock|05c4|09cc|ps4/.test(id);
    return {
      family: "playstation",
      shortName: isPs5 ? "PlayStation DualSense" : isPs4 ? "PlayStation DualShock" : "PlayStation Controller",
      confirmButtonIndex: 0, // Cross
      backButtonIndex: 1, // Circle
      altButtonIndex: 2, // Square
      squadButtonIndex: 3, // Triangle
    };
  }

  // Nintendo Switch Pro Controller / Joy-Con (Vendor 057e)
  if (/nintendo|switch|pro controller|joy-?con|057e|2009|2006|2007/.test(id)) {
    return {
      family: "switch",
      shortName: /joy-?con/.test(id) ? "Nintendo Joy-Con" : "Nintendo Switch Pro",
      // Authentic Nintendo physical layout: East (idx 1) = A Confirm, South (idx 0) = B Back
      confirmButtonIndex: 1,
      backButtonIndex: 0,
      altButtonIndex: 3, // North = X
      squadButtonIndex: 2, // West = Y
    };
  }

  // Microsoft Xbox (Series X|S, Xbox One, Xbox 360, XInput, Vendor 045e)
  if (/xbox|xinput|045e|microsoft|0b12|0b13|02ea|028e|02fd/.test(id)) {
    return {
      family: "xbox",
      shortName: /360/.test(id) ? "Xbox 360 Controller" : "Xbox Controller",
      confirmButtonIndex: 0, // A
      backButtonIndex: 1, // B
      altButtonIndex: 2, // X
      squadButtonIndex: 3, // Y
    };
  }

  // Generic / 8BitDo / Logitech / DirectInput standard mapping
  return {
    family: "generic",
    shortName: "Gamepad Controller",
    confirmButtonIndex: 0,
    backButtonIndex: 1,
    altButtonIndex: 2,
    squadButtonIndex: 3,
  };
}

export function getControllerActionLabel(family: ControllerFamily, action: ControllerAction): string {
  if (family === "playstation") {
    switch (action) {
      case "confirm": return "✕";
      case "back": return "○";
      case "alt": return "□";
      case "squad": return "△";
      case "prev_tab": return "L1";
      case "next_tab": return "R1";
      case "prev_sub": return "L2";
      case "next_sub": return "R2";
      case "ranks": return "SHARE";
      case "settings": return "OPTIONS";
      case "move": return "L / D-PAD";
      case "scroll": return "R STICK";
    }
  }
  if (family === "switch") {
    switch (action) {
      case "confirm": return "A";
      case "back": return "B";
      case "alt": return "X";
      case "squad": return "Y";
      case "prev_tab": return "L";
      case "next_tab": return "R";
      case "prev_sub": return "ZL";
      case "next_sub": return "ZR";
      case "ranks": return "−";
      case "settings": return "+";
      case "move": return "L / D-PAD";
      case "scroll": return "R STICK";
    }
  }
  // Xbox & Generic
  switch (action) {
    case "confirm": return "A";
    case "back": return "B";
    case "alt": return "X";
    case "squad": return "Y";
    case "prev_tab": return "LB";
    case "next_tab": return "RB";
    case "prev_sub": return "LT";
    case "next_sub": return "RT";
    case "ranks": return "VIEW";
    case "settings": return "MENU";
    case "move": return "LS / D-PAD";
    case "scroll": return "RS";
  }
}
