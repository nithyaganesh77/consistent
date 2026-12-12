package com.duo.risetogether

import android.content.Intent
import android.net.Uri
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.util.concurrent.ConcurrentHashMap

/**
 * Native Google Play Billing Library v8.0.0 Capacitor bridge.
 * Strictly NEVER grants Pro entitlements locally — returns purchase tokens so
 * the client sends them to Supabase Edge Function `verify-play-purchase`.
 */
@CapacitorPlugin(name = "PlayBilling")
class PlayBillingPlugin : Plugin(), PurchasesUpdatedListener {

    companion object {
        const val SUB_PRODUCT_ID = "duo_pro_subscription"
        const val LIFETIME_PRODUCT_ID = "duo_pro_lifetime"
    }

    private var billingClient: BillingClient? = null
    private val cachedProducts = ConcurrentHashMap<String, ProductDetails>()
    private var pendingPurchaseCall: PluginCall? = null
    private var pendingProductType: String = "subs"
    private var pendingBasePlanId: String = "monthly"

    private fun ensureClient(): BillingClient {
        val existing = billingClient
        if (existing != null) return existing

        val pendingParams = PendingPurchasesParams.newBuilder()
            .enableOneTimeProducts()
            .enablePrepaidPlans()
            .build()

        val client = BillingClient.newBuilder(context)
            .setListener(this)
            .enablePendingPurchases(pendingParams)
            .enableAutoServiceReconnection()
            .build()

        billingClient = client
        return client
    }

    private fun withConnectedBilling(call: PluginCall, block: (BillingClient) -> Unit) {
        val client = ensureClient()
        if (client.isReady) {
            block(client)
            return
        }
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(result: BillingResult) {
                if (result.responseCode == BillingClient.BillingResponseCode.OK) {
                    block(client)
                } else {
                    call.reject("Google Play Billing unavailable (${result.responseCode}): ${result.debugMessage}")
                }
            }

            override fun onBillingServiceDisconnected() {
                // Auto-reconnection enabled in Billing Library v8.0.0
            }
        })
    }

    @PluginMethod
    fun queryProducts(call: PluginCall) {
        withConnectedBilling(call) { client ->
            val subQuery = QueryProductDetailsParams.newBuilder()
                .setProductList(
                    listOf(
                        QueryProductDetailsParams.Product.newBuilder()
                            .setProductId(SUB_PRODUCT_ID)
                            .setProductType(BillingClient.ProductType.SUBS)
                            .build()
                    )
                )
                .build()

            val inappQuery = QueryProductDetailsParams.newBuilder()
                .setProductList(
                    listOf(
                        QueryProductDetailsParams.Product.newBuilder()
                            .setProductId(LIFETIME_PRODUCT_ID)
                            .setProductType(BillingClient.ProductType.INAPP)
                            .build()
                    )
                )
                .build()

            val outArray = JSArray()

            client.queryProductDetailsAsync(subQuery) { subRes, subDetailsResult ->
                if (subRes.responseCode == BillingClient.BillingResponseCode.OK) {
                    for (pd in subDetailsResult.productDetailsList) {
                        cachedProducts[pd.productId] = pd
                        for (offer in pd.subscriptionOfferDetails ?: emptyList()) {
                            val phase = offer.pricingPhases.pricingPhaseList.firstOrNull()
                            outArray.put(
                                JSObject()
                                    .put("productId", pd.productId)
                                    .put("productType", "subs")
                                    .put("basePlanId", offer.basePlanId)
                                    .put("offerToken", offer.offerToken)
                                    .put("title", pd.title)
                                    .put("formattedPrice", phase?.formattedPrice ?: "")
                                    .put("priceCurrencyCode", phase?.priceCurrencyCode ?: "INR")
                            )
                        }
                    }
                }

                client.queryProductDetailsAsync(inappQuery) { inappRes, inappDetailsResult ->
                    if (inappRes.responseCode == BillingClient.BillingResponseCode.OK) {
                        for (pd in inappDetailsResult.productDetailsList) {
                            cachedProducts[pd.productId] = pd
                            val oneTime = pd.oneTimePurchaseOfferDetails
                            outArray.put(
                                JSObject()
                                    .put("productId", pd.productId)
                                    .put("productType", "inapp")
                                    .put("basePlanId", "lifetime")
                                    .put("offerToken", oneTime?.offerToken ?: "")
                                    .put("title", pd.title)
                                    .put("formattedPrice", oneTime?.formattedPrice ?: "")
                                    .put("priceCurrencyCode", oneTime?.priceCurrencyCode ?: "INR")
                            )
                        }
                    }

                    call.resolve(JSObject().put("products", outArray))
                }
            }
        }
    }

    @PluginMethod
    fun launchPurchase(call: PluginCall) {
        val productId = call.getString("productId") ?: return call.reject("Missing productId")
        val productType = if (call.getString("productType") == "inapp") "inapp" else "subs"
        val basePlanId = call.getString("basePlanId") ?: if (productType == "inapp") "lifetime" else "monthly"
        val requestedOfferToken = call.getString("offerToken")
        val obfuscatedAccountId = call.getString("obfuscatedAccountId")

        val act = activity ?: return call.reject("Activity unavailable")

        withConnectedBilling(call) { client ->
            fun startFlow(pd: ProductDetails) {
                val productParamsBuilder = BillingFlowParams.ProductDetailsParams.newBuilder()
                    .setProductDetails(pd)

                if (productType == "subs") {
                    val offer = pd.subscriptionOfferDetails?.firstOrNull { it.basePlanId == basePlanId }
                        ?: pd.subscriptionOfferDetails?.firstOrNull()
                    val token = requestedOfferToken?.takeIf { it.isNotBlank() } ?: offer?.offerToken
                    if (token.isNullOrBlank()) {
                        call.reject("No active subscription offer found in Google Play Console for $basePlanId.")
                        return
                    }
                    productParamsBuilder.setOfferToken(token)
                } else {
                    val offerToken = requestedOfferToken?.takeIf { it.isNotBlank() }
                        ?: pd.oneTimePurchaseOfferDetails?.offerToken
                    if (!offerToken.isNullOrBlank()) {
                        productParamsBuilder.setOfferToken(offerToken)
                    }
                }

                val flowBuilder = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(productParamsBuilder.build()))

                if (!obfuscatedAccountId.isNullOrBlank()) {
                    flowBuilder.setObfuscatedAccountId(obfuscatedAccountId)
                }

                pendingPurchaseCall = call
                pendingProductType = productType
                pendingBasePlanId = basePlanId

                act.runOnUiThread {
                    val launchRes = client.launchBillingFlow(act, flowBuilder.build())
                    if (launchRes.responseCode != BillingClient.BillingResponseCode.OK) {
                        pendingPurchaseCall = null
                        call.reject("Could not open Play Billing sheet (${launchRes.responseCode}): ${launchRes.debugMessage}")
                    }
                }
            }

            val cached = cachedProducts[productId]
            if (cached != null) {
                startFlow(cached)
            } else {
                val playType = if (productType == "inapp") BillingClient.ProductType.INAPP else BillingClient.ProductType.SUBS
                val query = QueryProductDetailsParams.newBuilder()
                    .setProductList(
                        listOf(
                            QueryProductDetailsParams.Product.newBuilder()
                                .setProductId(productId)
                                .setProductType(playType)
                                .build()
                        )
                    )
                    .build()
                client.queryProductDetailsAsync(query) { res, detailsResult ->
                    val pd = if (res.responseCode == BillingClient.BillingResponseCode.OK) {
                        detailsResult.productDetailsList.firstOrNull()
                    } else null
                    if (pd == null) {
                        call.reject("Product $productId is not configured or published in Google Play Console yet.")
                    } else {
                        cachedProducts[pd.productId] = pd
                        startFlow(pd)
                    }
                }
            }
        }
    }

    override fun onPurchasesUpdated(billingResult: BillingResult, purchases: MutableList<Purchase>?) {
        val call = pendingPurchaseCall ?: return
        pendingPurchaseCall = null

        when (billingResult.responseCode) {
            BillingClient.BillingResponseCode.OK -> {
                val p = purchases?.firstOrNull()
                if (p == null) {
                    call.reject("Purchase completed with empty purchase payload.")
                    return
                }
                call.resolve(
                    JSObject()
                        .put("purchaseToken", p.purchaseToken)
                        .put("productId", p.products.firstOrNull() ?: SUB_PRODUCT_ID)
                        .put("productType", pendingProductType)
                        .put("basePlanId", pendingBasePlanId)
                        .put("orderId", p.orderId ?: "")
                        .put("purchaseState", p.purchaseState)
                        .put("isAcknowledged", p.isAcknowledged)
                )
            }
            BillingClient.BillingResponseCode.USER_CANCELED -> {
                call.reject("Purchase canceled by user.")
            }
            BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED -> {
                call.reject("You already own this item on Google Play. Tap Restore Purchases to sync.")
            }
            else -> {
                call.reject("Google Play purchase failed (${billingResult.responseCode}): ${billingResult.debugMessage}")
            }
        }
    }

    @PluginMethod
    fun queryActivePurchases(call: PluginCall) {
        withConnectedBilling(call) { client ->
            val found = JSArray()
            val subsParams = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.SUBS)
                .build()
            client.queryPurchasesAsync(subsParams) { subRes, subPurchases ->
                if (subRes.responseCode == BillingClient.BillingResponseCode.OK) {
                    for (p in subPurchases) {
                        found.put(
                            JSObject()
                                .put("purchaseToken", p.purchaseToken)
                                .put("productId", p.products.firstOrNull() ?: SUB_PRODUCT_ID)
                                .put("productType", "subs")
                                .put("orderId", p.orderId ?: "")
                                .put("purchaseState", p.purchaseState)
                                .put("isAcknowledged", p.isAcknowledged)
                        )
                    }
                }

                val inappParams = QueryPurchasesParams.newBuilder()
                    .setProductType(BillingClient.ProductType.INAPP)
                    .build()
                client.queryPurchasesAsync(inappParams) { inappRes, inappPurchases ->
                    if (inappRes.responseCode == BillingClient.BillingResponseCode.OK) {
                        for (p in inappPurchases) {
                            found.put(
                                JSObject()
                                    .put("purchaseToken", p.purchaseToken)
                                    .put("productId", p.products.firstOrNull() ?: LIFETIME_PRODUCT_ID)
                                    .put("productType", "inapp")
                                    .put("orderId", p.orderId ?: "")
                                    .put("purchaseState", p.purchaseState)
                                    .put("isAcknowledged", p.isAcknowledged)
                            )
                        }
                    }
                    call.resolve(JSObject().put("purchases", found))
                }
            }
        }
    }

    @PluginMethod
    fun openManageSubscriptions(call: PluginCall) {
        try {
            val intent = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/account/subscriptions?package=${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (e: Exception) {
            call.reject("Unable to open Google Play subscriptions: ${e.message}")
        }
    }
}
