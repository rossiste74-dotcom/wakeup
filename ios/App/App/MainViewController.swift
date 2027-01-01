import UIKit
import Capacitor

class MainViewController: CAPBridgeViewController {
    private var isLightMode = false

    override var preferredStatusBarStyle: UIStatusBarStyle {
        return isLightMode ? .darkContent : .lightContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        applyThemeMode("dark")
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SystemBarThemePlugin())
        bridge?.registerPluginInstance(HealthConnectLauncherPlugin())
        bridge?.registerPluginInstance(NativeAiPlugin())
        bridge?.registerPluginInstance(WorkoutLiveSessionPlugin())
    }

    func applyThemeMode(_ mode: String) {
        let light = (mode == "light")
        isLightMode = light

        let bgColor = light
            ? UIColor(red: 244.0 / 255.0, green: 244.0 / 255.0, blue: 245.0 / 255.0, alpha: 1.0)
            : UIColor(red: 9.0 / 255.0, green: 9.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)

        view.backgroundColor = bgColor
        webView?.isOpaque = false
        webView?.backgroundColor = bgColor
        webView?.scrollView.backgroundColor = bgColor
        overrideUserInterfaceStyle = light ? .light : .dark
        setNeedsStatusBarAppearanceUpdate()
    }
}
