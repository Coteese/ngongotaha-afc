/* ================================================================
   NGONGOTĀHĀ AFC CLUB SHOP
   shop.js

   Product information is loaded from the external data website
   through content.js and window.SiteContentPromise.

   This is a browser-only shopping prototype:
   - No payments are processed.
   - No customer details are collected.
   - No real orders are created.
   - No emails are sent.
   - The shopping bag is saved in browser storage.

   Stripe is NOT configured or connected.
   ================================================================ */

(function () {
    "use strict";

    /* ============================================================
       CONFIGURATION
       ============================================================ */

    const STORAGE_KEY = "ngongotahaAfcShopBag";
    const CURRENCY = "NZD";

    const DATA_BASE =
        "https://coteese.github.io/ngongotaha-data/";

    /*
       These arrays are populated from the external website.
       No product prices or product details are hardcoded here.
    */

    let PRODUCTS = [];
    let CATEGORIES = [];

    let cart = [];

    let activeFilter = "all";

    let toastTimer = null;

    let previousFocusedElement = null;


    /* ============================================================
       ELEMENTS
       ============================================================ */

    const elements = {
        productGrid: document.getElementById("shopProductGrid"),

        filters: document.querySelector(".shop-filters"),

        searchInput: document.getElementById("shopSearchInput"),

        emptyResults: document.getElementById("shopEmptyResults"),

        openBagButton: document.getElementById("shopOpenBag"),

        bagCount: document.getElementById("shopBagCount"),

        drawer: document.getElementById("shopDrawer"),

        drawerOverlay: document.getElementById("shopDrawerOverlay"),

        closeBagButton: document.getElementById("shopCloseBag"),

        continueShoppingButton:
            document.getElementById("shopContinueShopping"),

        cartItems: document.getElementById("shopCartItems"),

        cartSubtotal: document.getElementById("shopCartSubtotal"),

        checkoutButton:
            document.getElementById("shopCheckoutButton"),

        checkoutModal:
            document.getElementById("shopCheckoutModal"),

        closeCheckoutButton:
            document.getElementById("shopCloseCheckout"),

        returnToBagButton:
            document.getElementById("shopReturnToBag"),

        toast: document.getElementById("shopToast"),

        toastMessage:
            document.getElementById("shopToastMessage"),

        heroImage: document.getElementById("shopHeroImage"),

        heroFallback:
            document.getElementById("shopHeroFallback"),

        openSizeGuideButton:
            document.getElementById("shopOpenSizeGuide"),

        sizeGuideModal:
            document.getElementById("shopSizeGuideModal"),

        closeSizeGuideButton:
            document.getElementById("shopCloseSizeGuide")
    };


    /* ============================================================
       GENERAL HELPERS
       ============================================================ */

    function formatMoney(amount) {
        return new Intl.NumberFormat("en-NZ", {
            style: "currency",
            currency: CURRENCY
        }).format(Number(amount) || 0);
    }


    function escapeHTML(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }


    function getProduct(productId) {
        return PRODUCTS.find(function (product) {
            return product.id === productId;
        }) || null;
    }


    function getCartQuantity() {
        return cart.reduce(function (total, item) {
            return total + item.quantity;
        }, 0);
    }


    function getCartSubtotal() {
        return cart.reduce(function (total, item) {
            return total + item.price * item.quantity;
        }, 0);
    }


    function getCartItemKey(productId, size) {
        return productId + "::" + size;
    }


    /* ============================================================
       PRODUCT IMAGE HANDLING
       ============================================================ */

    /*
       The external product data contains image filenames.

       Try the external data website's images folder first,
       followed by its root and assets folder.

       If none of those work, try the main club website's
       local image folder.

       This allows the shop to work with different image
       folder arrangements without changing the JSON data.
    */

    function getImageCandidates(image) {
        if (!image) {
            return [];
        }

        const imagePath = String(image).trim();

        if (!imagePath) {
            return [];
        }

        if (
            imagePath.startsWith("http://") ||
            imagePath.startsWith("https://") ||
            imagePath.startsWith("data:")
        ) {
            return [imagePath];
        }

        const cleanPath = imagePath.replace(/^\/+/, "");

        return [
            DATA_BASE + "images/" + cleanPath,
            DATA_BASE + cleanPath,
            DATA_BASE + "assets/" + cleanPath,
            cleanPath
        ];
    }


    function setImageFallback(imageElement, image) {
        const candidates = getImageCandidates(image);

        let currentIndex = 0;

        imageElement.onerror = function () {
            currentIndex++;

            if (currentIndex < candidates.length) {
                imageElement.src = candidates[currentIndex];
            } else {
                imageElement.style.display = "none";

                const fallback =
                    imageElement.parentElement.querySelector(
                        ".shop-product-image-fallback"
                    );

                if (fallback) {
                    fallback.style.display = "flex";
                }
            }
        };

        if (candidates.length > 0) {
            imageElement.src = candidates[0];
        } else {
            imageElement.style.display = "none";
        }
    }


    function getProductImage(product) {
        const candidates = getImageCandidates(product.image);

        return candidates.length ? candidates[0] : "";
    }


    /* ============================================================
       PRODUCT DATA NORMALISATION
       ============================================================ */

    /*
       The external JSON stores sizes as comma-separated text.

       This function also supports an array of sizes in case
       the external data structure changes in the future.
    */

    function getProductSizes(product) {
        if (Array.isArray(product.sizes)) {
            return product.sizes
                .map(function (size) {
                    return String(size).trim();
                })
                .filter(Boolean);
        }

        if (typeof product.sizes === "string") {
            return product.sizes
                .split(",")
                .map(function (size) {
                    return size.trim();
                })
                .filter(Boolean);
        }

        return [];
    }


    function normaliseProduct(product) {
        if (!product || typeof product !== "object") {
            return null;
        }

        if (!product.id || !product.name) {
            return null;
        }

        const sizes = getProductSizes(product);

        return {
            id: String(product.id),

            name: String(product.name),

            category: String(product.category || ""),

            price: Number(product.price) || 0,

            image: String(product.image || ""),

            description: String(product.description || ""),

            badge: String(product.badge || ""),

            sizes: sizes,

            hasSize: sizes.length > 0,

            visible: product.visible !== false
        };
    }


    /* ============================================================
       LOAD EXTERNAL PRODUCT DATA
       ============================================================ */

    async function loadExternalShopData() {
        if (!elements.productGrid) {
            console.error(
                "Club shop product grid could not be found."
            );

            return false;
        }

        elements.productGrid.innerHTML = `
            <div style="
                grid-column: 1 / -1;
                padding: 35px 20px;
                color: #bbbbbb;
                text-align: center;
            ">
                Loading club products...
            </div>
        `;

        try {
            /*
               content.js creates this promise after loading
               the external site-content.json file.
            */

            if (!window.SiteContentPromise) {
                throw new Error(
                    "SiteContentPromise was not found. Check that content.js loads before shop.js."
                );
            }

            const data = await window.SiteContentPromise;

            if (!data || typeof data !== "object") {
                throw new Error(
                    "The external website returned no usable data."
                );
            }

            /*
               Read the products and categories directly
               from the external JSON data.
            */

            const externalProducts = Array.isArray(data.shopProducts)
                ? data.shopProducts
                : [];

            const externalCategories = Array.isArray(data.shopCategories)
                ? data.shopCategories
                : [];

            PRODUCTS = externalProducts
                .map(normaliseProduct)
                .filter(function (product) {
                    return product && product.visible;
                });

            CATEGORIES = externalCategories.filter(function (category) {
                return (
                    category &&
                    category.id &&
                    category.label
                );
            });

            console.log(
                "Ngongotāhā AFC shop products loaded:",
                PRODUCTS
            );

            console.log(
                "Ngongotāhā AFC shop categories loaded:",
                CATEGORIES
            );

            if (PRODUCTS.length === 0) {
                throw new Error(
                    "No visible shop products were found in the external data."
                );
            }

            return true;

        } catch (error) {
            console.error(
                "Unable to load the external shop data:",
                error
            );

            elements.productGrid.innerHTML = `
                <div style="
                    grid-column: 1 / -1;
                    padding: 35px 20px;
                    color: #cccccc;
                    background: rgba(255,255,255,0.03);
                    border: 1px dashed rgba(255,255,255,0.15);
                    border-radius: 5px;
                    text-align: center;
                    line-height: 1.8;
                ">
                    <h3 style="color:#ffffff; margin-bottom:10px;">
                        Shop temporarily unavailable
                    </h3>

                    <p>
                        We couldn't load the club shop products.
                        Please refresh the page and try again.
                    </p>

                    <p style="font-size:11px; color:#888;">
                        If the problem continues, please contact the club.
                    </p>
                </div>
            `;

            return false;
        }
    }


    /* ============================================================
       CREATE PRODUCT CARDS
       ============================================================ */

    function createProductCard(product) {
        const safeId = escapeHTML(product.id);

        const safeName = escapeHTML(product.name);

        const safeCategory = escapeHTML(product.category);

        const safeDescription = escapeHTML(product.description);

        const safeBadge = escapeHTML(product.badge);

        const sizes = product.sizes;

        let sizeHTML = "";

        if (product.hasSize) {
            sizeHTML = `
                <div class="shop-product-options">

                    <label for="shop-size-${safeId}">
                        Choose Size
                    </label>

                    <select
                        class="shop-size-select"
                        id="shop-size-${safeId}"
                        data-size-for="${safeId}"
                    >

                        <option value="">
                            Select a size
                        </option>

                        ${sizes.map(function (size) {
                            return `
                                <option value="${escapeHTML(size)}">
                                    ${escapeHTML(size)}
                                </option>
                            `;
                        }).join("")}

                    </select>

                </div>
            `;
        } else {
            sizeHTML = `
                <div class="shop-product-options">

                    <label>Size</label>

                    <select
                        class="shop-size-select"
                        disabled
                    >
                        <option>One Size</option>
                    </select>

                </div>
            `;
        }

        return `
            <article
                class="shop-product-card"
                data-product-id="${safeId}"
                data-category="${safeCategory}"
                data-search="${escapeHTML(
                    product.name + " " +
                    product.description + " " +
                    product.category
                )}"
            >

                <div class="shop-product-image">

                    ${safeBadge ? `
                        <span class="shop-product-badge">
                            ${safeBadge}
                        </span>
                    ` : ""}

                    <img
                        src=""
                        alt="${safeName}"
                        loading="lazy"
                        data-product-image="${safeId}"
                    >

                    <div class="shop-product-image-fallback">

                        <div class="shop-product-image-fallback-symbol">
                            ⚽
                        </div>

                        <span>
                            Product image unavailable
                        </span>

                    </div>

                </div>


                <div class="shop-product-content">

                    <div class="shop-product-category">
                        ${safeCategory.replace(/-/g, " ")}
                    </div>

                    <h3>${safeName}</h3>

                    <p class="shop-product-description">
                        ${safeDescription}
                    </p>

                    <div class="shop-product-price">
                        ${formatMoney(product.price)}
                        <small>NZD</small>
                    </div>

                    ${sizeHTML}

                    <button
                        type="button"
                        class="shop-product-add"
                        data-product-id="${safeId}"
                    >

                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M5 8h14l1 13H4L5 8Z"></path>
                            <path d="M9 9V6a3 3 0 0 1 6 0v3"></path>
                        </svg>

                        Add To Bag

                    </button>

                </div>

            </article>
        `;
    }


    function renderProducts() {
        if (!elements.productGrid) {
            return;
        }

        if (PRODUCTS.length === 0) {
            elements.productGrid.innerHTML = "";
            return;
        }

        elements.productGrid.innerHTML = PRODUCTS
            .map(createProductCard)
            .join("");

        /*
           Set the correct image source after creating the cards.
        */

        PRODUCTS.forEach(function (product) {
            const imageElement = elements.productGrid.querySelector(
                '[data-product-image="' + product.id + '"]'
            );

            if (imageElement) {
                setImageFallback(imageElement, product.image);
            }
        });
    }


    /* ============================================================
       CATEGORY FILTERS
       ============================================================ */

    function renderCategoryFilters() {
        if (!elements.filters) {
            return;
        }

        let filterHTML = `
            <button
                type="button"
                class="shop-filter-button active"
                data-filter="all"
                aria-pressed="true"
            >
                All Products
            </button>
        `;

        CATEGORIES.forEach(function (category) {
            filterHTML += `
                <button
                    type="button"
                    class="shop-filter-button"
                    data-filter="${escapeHTML(category.id)}"
                    aria-pressed="false"
                >
                    ${escapeHTML(category.label)}
                </button>
            `;
        });

        elements.filters.innerHTML = filterHTML;
    }


    function setActiveFilter(filter) {
        activeFilter = filter;

        if (!elements.filters) {
            return;
        }

        elements.filters
            .querySelectorAll(".shop-filter-button")
            .forEach(function (button) {
                const isActive =
                    button.dataset.filter === filter;

                button.classList.toggle("active", isActive);

                button.setAttribute(
                    "aria-pressed",
                    String(isActive)
                );
            });

        filterProducts();
    }


    /* ============================================================
       SEARCH AND FILTERING
       ============================================================ */

    function filterProducts() {
        if (!elements.productGrid) {
            return;
        }

        const searchTerm = elements.searchInput
            ? elements.searchInput.value.trim().toLowerCase()
            : "";

        const productCards =
            elements.productGrid.querySelectorAll(
                ".shop-product-card"
            );

        let visibleProducts = 0;

        productCards.forEach(function (card) {
            const category = card.dataset.category || "";

            const searchableText = (
                (card.dataset.search || "") +
                " " +
                card.textContent
            ).toLowerCase();

            const matchesCategory =
                activeFilter === "all" ||
                category === activeFilter;

            const matchesSearch =
                searchTerm === "" ||
                searchableText.includes(searchTerm);

            const visible =
                matchesCategory && matchesSearch;

            card.hidden = !visible;

            if (visible) {
                visibleProducts++;
            }
        });

        if (elements.emptyResults) {
            elements.emptyResults.classList.toggle(
                "visible",
                visibleProducts === 0
            );
        }
    }


    /* ============================================================
       SELECTING PRODUCT SIZES
       ============================================================ */

    function getSelectedSize(productId) {
        const product = getProduct(productId);

        if (!product) {
            return null;
        }

        if (!product.hasSize) {
            return "One Size";
        }

        const sizeSelect = document.querySelector(
            '[data-size-for="' + productId + '"]'
        );

        if (!sizeSelect) {
            return null;
        }

        return sizeSelect.value || null;
    }


    /* ============================================================
       SHOPPING BAG STORAGE
       ============================================================ */

    function loadCart() {
        try {
            const saved = localStorage.getItem(STORAGE_KEY);

            if (!saved) {
                return [];
            }

            const parsed = JSON.parse(saved);

            if (!Array.isArray(parsed)) {
                return [];
            }

            return parsed.filter(function (item) {
                if (!item || typeof item !== "object") {
                    return false;
                }

                const product = getProduct(item.productId);

                if (!product) {
                    return false;
                }

                if (
                    typeof item.size !== "string" ||
                    !item.size.trim()
                ) {
                    return false;
                }

                if (
                    !Number.isInteger(item.quantity) ||
                    item.quantity < 1 ||
                    item.quantity > 99
                ) {
                    return false;
                }

                return true;

            }).map(function (item) {
                const product = getProduct(item.productId);

                return {
                    productId: product.id,
                    name: product.name,
                    price: product.price,
                    image: product.image,
                    size: item.size,
                    quantity: item.quantity
                };
            });

        } catch (error) {
            console.warn(
                "The saved shopping bag could not be loaded.",
                error
            );

            return [];
        }
    }


    function saveCart() {
        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(cart)
            );
        } catch (error) {
            console.warn(
                "The shopping bag could not be saved.",
                error
            );
        }
    }


    /* ============================================================
       ADDING PRODUCTS TO THE BAG
       ============================================================ */

    function addToCart(productId) {
        const product = getProduct(productId);

        if (!product) {
            showToast("This product could not be found.");
            return;
        }

        const size = getSelectedSize(productId);

        if (!size) {
            showToast("Please choose a size first.");

            const sizeSelect = document.querySelector(
                '[data-size-for="' + productId + '"]'
            );

            if (sizeSelect) {
                sizeSelect.focus();
            }

            return;
        }

        const existingItem = cart.find(function (item) {
            return (
                item.productId === productId &&
                item.size === size
            );
        });

        if (existingItem) {
            if (existingItem.quantity >= 99) {
                showToast(
                    "You can add a maximum of 99 of each item."
                );

                return;
            }

            existingItem.quantity++;

        } else {
            cart.push({
                productId: product.id,
                name: product.name,
                price: product.price,
                image: product.image,
                size: size,
                quantity: 1
            });
        }

        saveCart();

        renderCart();

        showToast(product.name + " added to your bag.");

        openCart();
    }


    /* ============================================================
       CHANGE QUANTITY AND REMOVE ITEMS
       ============================================================ */

    function changeQuantity(productId, size, change) {
        const item = cart.find(function (cartItem) {
            return (
                cartItem.productId === productId &&
                cartItem.size === size
            );
        });

        if (!item) {
            return;
        }

        const newQuantity = item.quantity + change;

        if (newQuantity < 1) {
            removeFromCart(productId, size);
            return;
        }

        if (newQuantity > 99) {
            showToast(
                "You can add a maximum of 99 of each item."
            );

            return;
        }

        item.quantity = newQuantity;

        saveCart();

        renderCart();
    }


    function removeFromCart(productId, size) {
        cart = cart.filter(function (item) {
            return !(
                item.productId === productId &&
                item.size === size
            );
        });

        saveCart();

        renderCart();

        showToast("Item removed from your bag.");
    }


    /* ============================================================
       CART ITEM HTML
       ============================================================ */

    function createCartItemHTML(item) {
        const safeName = escapeHTML(item.name);

        const safeSize = escapeHTML(item.size);

        const safeProductId = escapeHTML(item.productId);

        const lineTotal = item.price * item.quantity;

        return `
            <article class="shop-cart-item">

                <div class="shop-cart-item-image">

                    <img
                        src="${escapeHTML(getProductImage(item))}"
                        alt="${safeName}"
                        loading="lazy"
                    >

                </div>


                <div>

                    <h3>${safeName}</h3>

                    <div class="shop-cart-item-meta">
                        Size: ${safeSize}
                    </div>

                    <div class="shop-cart-item-price">
                        ${formatMoney(lineTotal)}
                    </div>


                    <div class="shop-cart-item-controls">

                        <div
                            class="shop-quantity-control"
                            aria-label="Change quantity"
                        >

                            <button
                                type="button"
                                data-cart-action="decrease"
                                data-product-id="${safeProductId}"
                                data-size="${safeSize}"
                                aria-label="Decrease quantity"
                            >
                                −
                            </button>

                            <span>${item.quantity}</span>

                            <button
                                type="button"
                                data-cart-action="increase"
                                data-product-id="${safeProductId}"
                                data-size="${safeSize}"
                                aria-label="Increase quantity"
                            >
                                +
                            </button>

                        </div>


                        <button
                            type="button"
                            class="shop-remove-item"
                            data-cart-action="remove"
                            data-product-id="${safeProductId}"
                            data-size="${safeSize}"
                        >
                            Remove
                        </button>

                    </div>

                </div>

            </article>
        `;
    }


    /* ============================================================
       RENDER SHOPPING BAG
       ============================================================ */

    function renderCart() {
        const totalQuantity = getCartQuantity();

        const subtotal = getCartSubtotal();

        if (elements.openBagButton) {
            elements.openBagButton.classList.toggle(
                "visible",
                totalQuantity > 0
            );

            elements.openBagButton.setAttribute(
                "aria-label",
                "Open shopping bag, " +
                totalQuantity +
                (totalQuantity === 1 ? " item" : " items")
            );
        }

        if (elements.bagCount) {
            elements.bagCount.textContent = totalQuantity;
        }

        if (elements.cartSubtotal) {
            elements.cartSubtotal.textContent =
                formatMoney(subtotal);
        }

        if (elements.checkoutButton) {
            elements.checkoutButton.disabled =
                cart.length === 0;
        }

        if (!elements.cartItems) {
            return;
        }

        if (cart.length === 0) {
            elements.cartItems.innerHTML = `
                <div class="shop-cart-empty">

                    <div
                        class="shop-cart-empty-icon"
                        aria-hidden="true"
                    >
                        🛍
                    </div>

                    <h3>Your bag is empty</h3>

                    <p>
                        Have a look through the club collection
                        and add something you like.
                    </p>

                </div>
            `;

            return;
        }

        elements.cartItems.innerHTML = cart
            .map(createCartItemHTML)
            .join("");
    }


    /* ============================================================
       OPEN AND CLOSE SHOPPING BAG
       ============================================================ */

    function openCart() {
        if (!elements.drawer || !elements.drawerOverlay) {
            return;
        }

        previousFocusedElement = document.activeElement;

        elements.drawer.classList.add("open");

        elements.drawerOverlay.classList.add("open");

        elements.drawer.setAttribute("aria-hidden", "false");

        elements.drawer.inert = false;

        elements.drawerOverlay.setAttribute(
            "aria-hidden",
            "false"
        );

        if (elements.openBagButton) {
            elements.openBagButton.setAttribute(
                "aria-expanded",
                "true"
            );
        }

        document.body.style.overflow = "hidden";

        window.setTimeout(function () {
            if (elements.closeBagButton) {
                elements.closeBagButton.focus();
            }
        }, 50);
    }


    function closeCart() {
        if (!elements.drawer || !elements.drawerOverlay) {
            return;
        }

        elements.drawer.classList.remove("open");

        elements.drawerOverlay.classList.remove("open");

        elements.drawer.setAttribute("aria-hidden", "true");

        elements.drawer.inert = true;

        elements.drawerOverlay.setAttribute(
            "aria-hidden",
            "true"
        );

        if (elements.openBagButton) {
            elements.openBagButton.setAttribute(
                "aria-expanded",
                "false"
            );
        }

        document.body.style.overflow = "";

        if (
            previousFocusedElement &&
            typeof previousFocusedElement.focus === "function"
        ) {
            previousFocusedElement.focus();
        }
    }


    /* ============================================================
       DEMONSTRATION CHECKOUT
       ============================================================ */

    /*
       This is deliberately still a demonstration-only checkout.

       It does not connect to Stripe or any payment service.
    */

    function openCheckoutMessage() {
        if (cart.length === 0) {
            showToast("Your shopping bag is empty.");
            return;
        }

        if (!elements.checkoutModal) {
            showToast("Checkout is not available yet.");
            return;
        }

        closeCart();

        elements.checkoutModal.classList.add("open");

        elements.checkoutModal.setAttribute(
            "aria-hidden",
            "false"
        );

        document.body.style.overflow = "hidden";

        window.setTimeout(function () {
            if (elements.closeCheckoutButton) {
                elements.closeCheckoutButton.focus();
            }
        }, 50);
    }


    function closeCheckoutMessage() {
        if (!elements.checkoutModal) {
            return;
        }

        elements.checkoutModal.classList.remove("open");

        elements.checkoutModal.setAttribute(
            "aria-hidden",
            "true"
        );

        document.body.style.overflow = "";

        if (elements.openBagButton) {
            elements.openBagButton.focus();
        }
    }


    function returnToBag() {
        if (!elements.checkoutModal) {
            return;
        }

        elements.checkoutModal.classList.remove("open");

        elements.checkoutModal.setAttribute(
            "aria-hidden",
            "true"
        );

        document.body.style.overflow = "";

        openCart();
    }


    /* ============================================================
       TOAST NOTIFICATIONS
       ============================================================ */

    function showToast(message) {
        if (!elements.toast || !elements.toastMessage) {
            return;
        }

        elements.toastMessage.textContent = message;

        elements.toast.classList.add("visible");

        if (toastTimer) {
            window.clearTimeout(toastTimer);
        }

        toastTimer = window.setTimeout(function () {
            elements.toast.classList.remove("visible");
        }, 2800);
    }


    /* ============================================================
       SIZE GUIDE
       ============================================================ */

    function openSizeGuide() {
        if (!elements.sizeGuideModal) {
            return;
        }

        elements.sizeGuideModal.classList.add("open");

        elements.sizeGuideModal.setAttribute(
            "aria-hidden",
            "false"
        );

        document.body.style.overflow = "hidden";

        if (elements.closeSizeGuideButton) {
            elements.closeSizeGuideButton.focus();
        }
    }


    function closeSizeGuide() {
        if (!elements.sizeGuideModal) {
            return;
        }

        elements.sizeGuideModal.classList.remove("open");

        elements.sizeGuideModal.setAttribute(
            "aria-hidden",
            "true"
        );

        document.body.style.overflow = "";

        if (elements.openSizeGuideButton) {
            elements.openSizeGuideButton.focus();
        }
    }


    /* ============================================================
       EVENT LISTENERS
       ============================================================ */

    /*
       Product buttons use event delegation because the product
       cards are created after the external data has loaded.
    */

    if (elements.productGrid) {
        elements.productGrid.addEventListener(
            "click",
            function (event) {
                const button = event.target.closest(
                    ".shop-product-add"
                );

                if (!button) {
                    return;
                }

                addToCart(button.dataset.productId);
            }
        );
    }


    /*
       Category buttons also use event delegation because
       they are created dynamically.
    */

    if (elements.filters) {
        elements.filters.addEventListener(
            "click",
            function (event) {
                const button = event.target.closest(
                    ".shop-filter-button"
                );

                if (!button) {
                    return;
                }

                setActiveFilter(button.dataset.filter);
            }
        );
    }


    if (elements.searchInput) {
        elements.searchInput.addEventListener(
            "input",
            filterProducts
        );
    }


    if (elements.openBagButton) {
        elements.openBagButton.addEventListener(
            "click",
            openCart
        );
    }


    if (elements.closeBagButton) {
        elements.closeBagButton.addEventListener(
            "click",
            closeCart
        );
    }


    if (elements.drawerOverlay) {
        elements.drawerOverlay.addEventListener(
            "click",
            closeCart
        );
    }


    if (elements.continueShoppingButton) {
        elements.continueShoppingButton.addEventListener(
            "click",
            closeCart
        );
    }


    /*
       Cart quantity and remove buttons.
    */

    if (elements.cartItems) {
        elements.cartItems.addEventListener(
            "click",
            function (event) {
                const button = event.target.closest(
                    "[data-cart-action]"
                );

                if (!button) {
                    return;
                }

                const action = button.dataset.cartAction;

                const productId = button.dataset.productId;

                const size = button.dataset.size;

                if (!productId || !size) {
                    return;
                }

                if (action === "increase") {
                    changeQuantity(productId, size, 1);
                }

                if (action === "decrease") {
                    changeQuantity(productId, size, -1);
                }

                if (action === "remove") {
                    removeFromCart(productId, size);
                }
            }
        );
    }


    if (elements.checkoutButton) {
        elements.checkoutButton.addEventListener(
            "click",
            openCheckoutMessage
        );
    }


    if (elements.closeCheckoutButton) {
        elements.closeCheckoutButton.addEventListener(
            "click",
            closeCheckoutMessage
        );
    }


    if (elements.returnToBagButton) {
        elements.returnToBagButton.addEventListener(
            "click",
            returnToBag
        );
    }


    if (elements.checkoutModal) {
        elements.checkoutModal.addEventListener(
            "click",
            function (event) {
                if (event.target === elements.checkoutModal) {
                    closeCheckoutMessage();
                }
            }
        );
    }


    if (elements.openSizeGuideButton) {
        elements.openSizeGuideButton.addEventListener(
            "click",
            openSizeGuide
        );
    }


    if (elements.closeSizeGuideButton) {
        elements.closeSizeGuideButton.addEventListener(
            "click",
            closeSizeGuide
        );
    }


    if (elements.sizeGuideModal) {
        elements.sizeGuideModal.addEventListener(
            "click",
            function (event) {
                if (event.target === elements.sizeGuideModal) {
                    closeSizeGuide();
                }
            }
        );
    }


    /* ============================================================
       ESCAPE KEY
       ============================================================ */

    document.addEventListener("keydown", function (event) {
        if (event.key !== "Escape") {
            return;
        }

        if (
            elements.sizeGuideModal &&
            elements.sizeGuideModal.classList.contains("open")
        ) {
            closeSizeGuide();
            return;
        }

        if (
            elements.checkoutModal &&
            elements.checkoutModal.classList.contains("open")
        ) {
            closeCheckoutMessage();
            return;
        }

        if (
            elements.drawer &&
            elements.drawer.classList.contains("open")
        ) {
            closeCart();
        }
    });


    /* ============================================================
       HERO IMAGE FALLBACK
       ============================================================ */

    if (elements.heroImage) {
        elements.heroImage.addEventListener(
            "error",
            function () {
                elements.heroImage.style.display = "none";

                if (elements.heroFallback) {
                    elements.heroFallback.style.display = "block";
                }
            }
        );
    }


    /* ============================================================
       INITIALISE SHOP
       ============================================================ */

    async function initialiseShop() {
        /*
           Wait for the external content.js file to finish
           loading the product data before building the shop.
        */

        const loaded = await loadExternalShopData();

        if (!loaded) {
            renderCart();
            return;
        }

        /*
           Build the products and category filters.
        */

        renderProducts();

        renderCategoryFilters();

        /*
           Load the saved shopping bag only after the external
           product data has arrived. This ensures old cart items
           are checked against the current product list.
        */

        cart = loadCart();

        renderCart();

        filterProducts();

        console.log(
            "Ngongotāhā AFC Club Shop initialised successfully."
        );
    }


    initialiseShop();

})();
