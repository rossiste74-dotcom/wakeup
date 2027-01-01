import Foundation
import Capacitor
#if canImport(FoundationModels)
import FoundationModels
#endif

@objc(NativeAiPlugin)
public class NativeAiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeAiPlugin"
    public let jsName = "NativeAi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generateText", returnType: CAPPluginReturnPromise)
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let model = SystemLanguageModel.default
            switch model.availability {
            case .available:
                call.resolve([
                    "available": true,
                    "provider": "apple_intelligence",
                    "modelName": "Apple Intelligence (On-Device)"
                ])
                return
            case .unavailable(let reason):
                call.resolve([
                    "available": false,
                    "provider": "none",
                    "reason": String(describing: reason)
                ])
                return
            @unknown default:
                call.resolve([
                    "available": false,
                    "provider": "none",
                    "reason": "unknown_availability"
                ])
                return
            }
        }
        #endif

        call.resolve([
            "available": false,
            "provider": "none",
            "reason": "ios_foundation_models_unavailable"
        ])
    }

    @objc func generateText(_ call: CAPPluginCall) {
        guard let userPrompt = call.getString("userPrompt"), !userPrompt.isEmpty else {
            call.reject("MISSING_USER_PROMPT")
            return
        }
        let systemPrompt = call.getString("systemPrompt") ?? ""

        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let model = SystemLanguageModel.default
            guard case .available = model.availability else {
                call.reject("NATIVE_AI_UNAVAILABLE")
                return
            }

            Task {
                do {
                    let session = systemPrompt.isEmpty
                        ? LanguageModelSession()
                        : LanguageModelSession(instructions: systemPrompt)
                    let response = try await session.respond(to: userPrompt)
                    call.resolve([
                        "text": response.content,
                        "provider": "apple_intelligence"
                    ])
                } catch {
                    call.reject("NATIVE_AI_ERROR: \(error.localizedDescription)")
                }
            }
            return
        }
        #endif

        call.reject("NATIVE_AI_UNAVAILABLE")
    }
}
