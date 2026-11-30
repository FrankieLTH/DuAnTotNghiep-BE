"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fallbackBaskets = exports.buildBaskets = exports.buildBasketReasons = exports.distributeBasketGuests = exports.generateCombos = exports.DEFAULT_BASKET_CONFIG = exports.calculateVoucherDiscount = exports.calculateNights = exports.calculateRoomPrice = exports.sortRoomsNaturalNew = exports.aggregateRoomTypeFeatures = exports.computeRoomDisplayStatus = exports.buildBatchPlan = exports.generateRoomNumbers = exports.parseRoomNumberInput = exports.suggestFloor = exports.normalizeRoomNumber = void 0;
__exportStar(require("./enums"), exports);
__exportStar(require("./constants"), exports);
__exportStar(require("./helpers"), exports);
__exportStar(require("./interfaces"), exports);
__exportStar(require("./recommendation"), exports);
__exportStar(require("./date-filters"), exports);
__exportStar(require("./helpers/roomSuggestion"), exports);
__exportStar(require("./helpers/roomNumbering"), exports);
var rooms_1 = require("./rooms");
Object.defineProperty(exports, "normalizeRoomNumber", { enumerable: true, get: function () { return rooms_1.normalizeRoomNumber; } });
Object.defineProperty(exports, "suggestFloor", { enumerable: true, get: function () { return rooms_1.suggestFloor; } });
Object.defineProperty(exports, "parseRoomNumberInput", { enumerable: true, get: function () { return rooms_1.parseRoomNumberInput; } });
Object.defineProperty(exports, "generateRoomNumbers", { enumerable: true, get: function () { return rooms_1.generateRoomNumbers; } });
Object.defineProperty(exports, "buildBatchPlan", { enumerable: true, get: function () { return rooms_1.buildBatchPlan; } });
Object.defineProperty(exports, "computeRoomDisplayStatus", { enumerable: true, get: function () { return rooms_1.computeRoomDisplayStatus; } });
Object.defineProperty(exports, "aggregateRoomTypeFeatures", { enumerable: true, get: function () { return rooms_1.aggregateRoomTypeFeatures; } });
Object.defineProperty(exports, "sortRoomsNaturalNew", { enumerable: true, get: function () { return rooms_1.sortRoomsNatural; } });
var pricing_1 = require("./helpers/pricing");
Object.defineProperty(exports, "calculateRoomPrice", { enumerable: true, get: function () { return pricing_1.calculateRoomPrice; } });
Object.defineProperty(exports, "calculateNights", { enumerable: true, get: function () { return pricing_1.calculateNights; } });
Object.defineProperty(exports, "calculateVoucherDiscount", { enumerable: true, get: function () { return pricing_1.calculateVoucherDiscount; } });
var baskets_1 = require("./helpers/baskets");
Object.defineProperty(exports, "DEFAULT_BASKET_CONFIG", { enumerable: true, get: function () { return baskets_1.DEFAULT_BASKET_CONFIG; } });
Object.defineProperty(exports, "generateCombos", { enumerable: true, get: function () { return baskets_1.generateCombos; } });
Object.defineProperty(exports, "distributeBasketGuests", { enumerable: true, get: function () { return baskets_1.distributeGuests; } });
Object.defineProperty(exports, "buildBasketReasons", { enumerable: true, get: function () { return baskets_1.buildReasons; } });
Object.defineProperty(exports, "buildBaskets", { enumerable: true, get: function () { return baskets_1.buildBaskets; } });
Object.defineProperty(exports, "fallbackBaskets", { enumerable: true, get: function () { return baskets_1.fallbackBaskets; } });
//# sourceMappingURL=index.js.map