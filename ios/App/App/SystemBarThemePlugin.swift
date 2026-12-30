import Foundation
import Capacitor

@objc(SystemBarThemePlugin)
public class SystemBarThemePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SystemBarThemePlugin"
    public let jsName = "SystemBarTheme"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setStyle", returnType: CAPPluginReturnPromise)
    ]

    @objc func setStyle(_ call: CAPPluginCall) {
        let mode = call.getString("mode") ?? "dark"
        DispatchQueue.main.async { [weak self] in
            if let vc = self?.bridge?.viewController as? MainViewController {
                vc.applyThemeMode(mode)
            }
            call.resolve()
        }
    }
}
